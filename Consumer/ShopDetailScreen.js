import React, { useState, useContext, useCallback, useEffect, useRef } from 'react';
import { View, Text, Image, StyleSheet, TouchableOpacity, FlatList, Dimensions, Modal, TextInput, Alert, AppState } from 'react-native';
import ConsumerNavBar from './ConsumerNavBar';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import GallonsImg from '../assets/Gallons.jpg';
import { API_BASE_URL } from '../config/api';
import { CartContext } from './CartContext';

const numColumns = 2;
const CARD_MARGIN = 12;
const CARD_WIDTH = (Dimensions.get('window').width - (numColumns + 1) * CARD_MARGIN) / numColumns;

export default function ShopDetailScreen({ route }) {
  const { shop, user } = route.params;
  const navigation = useNavigation();
  const [search, setSearch] = useState('');
  const [quantities, setQuantities] = useState({});
  const [purchaseModes, setPurchaseModes] = useState({}); // container_id -> 'with' | 'refill'
  const [localContainers, setLocalContainers] = useState(shop.containers);
  const { addToCart, clearCart } = useContext(CartContext);
  
  // Message modal state
  const [messageModalVisible, setMessageModalVisible] = useState(false);
  const [messageText, setMessageText] = useState('');
  const [messageLog, setMessageLog] = useState([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [selectedMessageId, setSelectedMessageId] = useState(null);
  
  // Rating state
  const [shopRating, setShopRating] = useState({ average_rating: 0, total_ratings: 0 });
  // Shop profile state
  const [shopProfile, setShopProfile] = useState(null);
  const [loadingProfile, setLoadingProfile] = useState(false);
  // Ref for refresh interval
  const refreshIntervalRef = useRef(null);

  // Rapid-click protection
  const isMountedRef = useRef(true);
  const fetchLockRef = useRef(false);
  const actionLockRef = useRef(false);
  const lastActionTimeRef = useRef(0);

  const renderGallon = ({ item: container }) => {
    // Find the up-to-date container from localContainers
    const localContainer = localContainers.find(c => c.container_id === container.container_id) || container;
    const qty = quantities[container.container_id] || 1;
    const setQty = (newQty) => {
      setQuantities((prev) => ({ ...prev, [container.container_id]: newQty }));
    };
    const mode = purchaseModes[container.container_id] || 'with';
    const setMode = (m) => setPurchaseModes(prev => ({ ...prev, [container.container_id]: m }));
    // pick price based on mode - use correct field names from database
    const basePrice = localContainer.price_with_container || localContainer.price || localContainer.Price || 0;
    const refillPriceValue = localContainer.price_refill || localContainer.refill_price || localContainer.Refill_Price || basePrice;
    
    const refillPrice = parseFloat(refillPriceValue) || parseFloat(basePrice) || 0;
    const withContainerPrice = parseFloat(basePrice) || 0;
    const displayPrice = mode === 'refill' ? refillPrice : withContainerPrice;
    return (
    <View style={styles.card}>
      {localContainer.image_base64 ? (
        <Image source={{ uri: `data:image/jpeg;base64,${localContainer.image_base64}` }} style={styles.productImg} resizeMode="cover" />
      ) : localContainer.image_path ? (
        <Image source={{ uri: `${API_BASE_URL}/${localContainer.image_path}` }} style={styles.productImg} resizeMode="cover" />
      ) : (
        <Image source={GallonsImg} style={styles.productImg} resizeMode="contain" />
      )}
        <Text style={styles.gallonName}>{localContainer.container_name || localContainer.Container_Name}</Text>
        <Text style={styles.gallonType}>{localContainer.container_type}</Text>
        <Text style={styles.gallonPrice}>
          ₱{displayPrice > 0 ? displayPrice.toFixed(2) : '0.00'}
        </Text>
        <Text style={styles.gallonStock}>Stock: {localContainer.stock_quantity}</Text>
        {localContainer.stock_quantity === 0 && (
          <Text style={{ color: 'red', fontWeight: 'bold', marginBottom: 8 }}>Out of Stock</Text>
        )}
        {/* Purchase mode selector */}
        <View style={{ flexDirection: 'row', backgroundColor: '#eaf6fa', borderRadius: 10, overflow: 'hidden', marginTop: 6, marginBottom: 8 }}>
          <TouchableOpacity onPress={() => setMode('with')} style={{ paddingVertical: 6, paddingHorizontal: 10, backgroundColor: mode === 'with' ? '#3FE0E8' : 'transparent' }}>
            <Text style={{ color: mode === 'with' ? '#fff' : '#3578C9', fontWeight: '600', fontSize: 12 }}>With Container</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setMode('refill')} style={{ paddingVertical: 6, paddingHorizontal: 10, backgroundColor: mode === 'refill' ? '#3FE0E8' : 'transparent' }}>
            <Text style={{ color: mode === 'refill' ? '#fff' : '#3578C9', fontWeight: '600', fontSize: 12 }}>Refill Only</Text>
          </TouchableOpacity>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginVertical: 8 }}>
          <TouchableOpacity onPress={() => setQty(qty > 1 ? qty - 1 : 1)} style={{ padding: 6, borderWidth: 1, borderColor: '#3FE0E8', borderRadius: 6 }} disabled={localContainer.stock_quantity === 0}>
            <Text style={{ fontSize: 18, color: '#3FE0E8' }}>-</Text>
          </TouchableOpacity>
          <Text style={{ marginHorizontal: 16, fontSize: 16 }}>{qty}</Text>
          <TouchableOpacity onPress={() => setQty(qty < localContainer.stock_quantity ? qty + 1 : qty)} style={{ padding: 6, borderWidth: 1, borderColor: '#3FE0E8', borderRadius: 6 }} disabled={localContainer.stock_quantity === 0}>
            <Text style={{ fontSize: 18, color: '#3FE0E8' }}>+</Text>
          </TouchableOpacity>
        </View>
      <View style={styles.buttonRow}>
          <TouchableOpacity 
            style={[styles.addCartBtn, localContainer.stock_quantity === 0 && { opacity: 0.5 }]} 
            onPress={() => {
              if (!isMountedRef.current || actionLockRef.current) return;
              const now = Date.now();
              if (now - lastActionTimeRef.current < 500) return; // Debounce 500ms
              
              actionLockRef.current = true;
              lastActionTimeRef.current = now;
              
              try {
              addToCart({ ...localContainer, price: displayPrice, shopName: shop.shop_name, quantity: qty, purchaseType: mode === 'refill' ? 'Refill only' : 'With container' });
              // Refresh stock immediately after adding to cart
                setTimeout(() => {
                  if (isMountedRef.current) {
                    fetchLatestContainers();
                  }
                  actionLockRef.current = false;
                }, 500);
              } catch (error) {
                console.error('Error adding to cart:', error);
                actionLockRef.current = false;
              }
            }} 
            disabled={localContainer.stock_quantity === 0 || qty > localContainer.stock_quantity || actionLockRef.current}
          >
            <Text style={styles.addCartText}>Add to cart</Text>
          </TouchableOpacity>
          <TouchableOpacity 
            style={[styles.buyNowBtn, localContainer.stock_quantity === 0 && { opacity: 0.5 }]} 
            onPress={() => {
              if (!isMountedRef.current || actionLockRef.current) return;
              const now = Date.now();
              if (now - lastActionTimeRef.current < 500) return; // Debounce 500ms
              
              actionLockRef.current = true;
              lastActionTimeRef.current = now;
              
              try {
              navigation.navigate('CartCheckout', { 
                user, 
                singleItem: { ...localContainer, price: displayPrice, shopName: shop.shop_name, quantity: qty, purchaseType: mode === 'refill' ? 'Refill only' : 'With container' },
                onOrderPlaced: () => {
                  // Refresh stock immediately when order is placed
                  setTimeout(() => {
                      if (isMountedRef.current) {
                    fetchLatestContainers();
                      }
                  }, 1000);
                }
              });
                // Reset lock after navigation
                setTimeout(() => {
                  actionLockRef.current = false;
                }, 1000);
              } catch (error) {
                console.error('Error navigating to checkout:', error);
                actionLockRef.current = false;
              }
            }} 
            disabled={localContainer.stock_quantity === 0 || qty > localContainer.stock_quantity || actionLockRef.current}
          >
            <Text style={styles.buyNowText}>Buy Now</Text>
          </TouchableOpacity>
      </View>
    </View>
    );
  };

  // Cleanup on unmount
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      fetchLockRef.current = false;
      actionLockRef.current = false;
    };
  }, []);

  const fetchLatestContainers = async () => {
    if (!isMountedRef.current || fetchLockRef.current) return;
    
    fetchLockRef.current = true;
    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);
      
      const response = await fetch(`${API_BASE_URL}/container.php?shop_id=${shop.shop_id}`, {
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      
      if (controller.signal.aborted || !isMountedRef.current) return;
      
      const data = await response.json();
      if (data.success && data.containers && isMountedRef.current) {
        setLocalContainers(data.containers);
      }
    } catch (e) {
      if (e.name === 'AbortError') return;
      console.log('Error fetching containers:', e);
    } finally {
      fetchLockRef.current = false;
    }
  };

  const fetchShopRating = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/get_shop_rating.php?shop_id=${shop.shop_id}`);
      const data = await response.json();
      if (data.success) {
        setShopRating({
          average_rating: data.average_rating || 0,
          total_ratings: data.total_ratings || 0
        });
      }
    } catch (e) {
      console.log('Error fetching shop rating:', e);
    }
  };

  const fetchShopProfile = async () => {
    try {
      setLoadingProfile(true);
      // Use existing get_shop_details.php endpoint with shop_id
      const response = await fetch(`${API_BASE_URL}/get_shop_details.php?shop_id=${shop.shop_id}`);
      const text = await response.text();
      if (!text || text.trim() === '') {
        throw new Error('Empty response from server');
      }
      const data = JSON.parse(text);
      if (data.success && data.shop) {
        setShopProfile(data.shop);
      }
    } catch (e) {
      console.log('Error fetching shop profile:', e);
    } finally {
      setLoadingProfile(false);
    }
  };

  // Set up real-time stock refresh
  useEffect(() => {
    // Initial fetch
    fetchLatestContainers();
    fetchShopRating();
    fetchShopProfile();
    
    // Set up periodic refresh for real-time stock updates (every 2 seconds)
    refreshIntervalRef.current = setInterval(() => {
      fetchLatestContainers();
    }, 2000);
    
    // Refresh when app comes to foreground
    const subscription = AppState.addEventListener('change', (nextAppState) => {
      if (nextAppState === 'active') {
        fetchLatestContainers();
      }
    });
    
    return () => {
      if (refreshIntervalRef.current) {
        clearInterval(refreshIntervalRef.current);
      }
      subscription?.remove();
    };
  }, [shop.shop_id]);
  
  // Refresh when screen comes into focus (e.g., returning from checkout)
  useFocusEffect(
    useCallback(() => {
      fetchLatestContainers();
      fetchShopRating();
      fetchShopProfile();
    }, [shop.shop_id])
  );

  // Message functionality
  const openMessageModal = () => {
    setMessageModalVisible(true);
    setMessageLog([]);
    setLoadingMessages(true);
    fetchMessages();
  };

  const fetchMessages = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/get_messages.php?consumer_id=${user.consumer_id}&distributor_id=${shop.distributor_id}`);
      
      const data = await response.json();
      if (data.success) {
        setMessageLog(data.messages || []);
      }
    } catch (error) {
      console.error('Error fetching messages:', error);
    } finally {
      setLoadingMessages(false);
    }
  };

  const sendMessage = async () => {
    if (!messageText.trim()) return;
    
    try {
      const response = await fetch(`${API_BASE_URL}/send_message.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          consumer_id: user.consumer_id,
          distributor_id: shop.distributor_id,
          message: messageText.trim(),
          sender: 'consumer'
        })
      });
      
      const data = await response.json();
      if (data.success) {
        setMessageText('');
        fetchMessages(); // Refresh messages
      } else {
        Alert.alert('Error', 'Failed to send message');
      }
    } catch (error) {
      console.error('Error sending message:', error);
      Alert.alert('Error', 'Failed to send message');
    }
  };

  const deleteMessage = async (messageId) => {
    try {
      const response = await fetch(`${API_BASE_URL}/delete_message.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message_id: messageId,
          consumer_id: user.consumer_id
        })
      });
      
      const data = await response.json();
      if (data.success) {
        // Remove the message from local state
        setMessageLog(prevMessages => prevMessages.filter(msg => msg.id !== messageId));
        setSelectedMessageId(null);
      } else {
        Alert.alert('Error', 'Failed to delete message');
      }
    } catch (error) {
      console.error('Error deleting message:', error);
      Alert.alert('Error', 'Failed to delete message');
    }
  };

  const handleMessageLongPress = (message) => {
    // Only allow deletion of messages sent by the current user
    if (message.sender === 'consumer') {
      setSelectedMessageId(message.id);
      Alert.alert(
        'Delete Message',
        'Are you sure you want to delete this message?',
        [
          { text: 'Cancel', style: 'cancel' },
          { 
            text: 'Delete', 
            style: 'destructive',
            onPress: () => deleteMessage(message.id)
          }
        ]
      );
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: '#f7fafd' }}>
      <ConsumerNavBar navigation={navigation} search={search} setSearch={setSearch} user={user} style={styles.fixedNavBar} />
      <View style={styles.shopHeader}>
        <View style={styles.shopInfoContainer}>
          <View style={styles.shopLogoContainer}>
            {shopProfile?.logo_image_base64 && shopProfile.logo_image_base64.trim() !== '' ? (
              <Image 
                source={{ uri: `data:image/jpeg;base64,${shopProfile.logo_image_base64}` }} 
                style={styles.shopImage} 
                resizeMode="cover" 
              />
            ) : shopProfile?.logo_image_path && shopProfile.logo_image_path.trim() !== '' ? (
              <Image 
                source={{ uri: `${API_BASE_URL}/${shopProfile.logo_image_path}` }} 
                style={styles.shopImage} 
                resizeMode="cover" 
              />
            ) : shop.logo_image_base64 && shop.logo_image_base64.trim() !== '' ? (
              <Image 
                source={{ uri: `data:image/jpeg;base64,${shop.logo_image_base64}` }} 
                style={styles.shopImage} 
                resizeMode="cover" 
              />
            ) : shop.logo_image_path && shop.logo_image_path.trim() !== '' ? (
              <Image 
                source={{ uri: `${API_BASE_URL}/${shop.logo_image_path}` }} 
                style={styles.shopImage} 
                resizeMode="cover" 
              />
            ) : shop.shop_image_base64 && shop.shop_image_base64.trim() !== '' ? (
              <Image 
                source={{ uri: `data:image/jpeg;base64,${shop.shop_image_base64}` }} 
                style={styles.shopImage} 
                resizeMode="cover" 
              />
            ) : shop.shop_image_path && shop.shop_image_path.trim() !== '' ? (
              <Image 
                source={{ uri: `${API_BASE_URL}/${shop.shop_image_path}` }} 
                style={styles.shopImage} 
                resizeMode="cover" 
              />
            ) : (
              <Image source={require('../assets/Icon1.png')} style={styles.shopImage} resizeMode="contain" />
            )}
          </View>
          <View style={styles.shopDetails}>
            <Text style={styles.shopTitle}>{shop.shop_name}</Text>
            <View style={styles.ratingContainer}>
              <View style={styles.starRatingContainer}>
                {[1, 2, 3, 4, 5].map((star) => (
                  <Text key={star} style={styles.starIcon}>
                    {star <= Math.round(shopRating.average_rating) ? '★' : '☆'}
                  </Text>
                ))}
              </View>
              <Text style={styles.ratingText}>
                {shopRating.average_rating > 0 
                  ? `${shopRating.average_rating.toFixed(1)}/5 (${shopRating.total_ratings} ${shopRating.total_ratings === 1 ? 'rating' : 'ratings'})`
                  : 'No ratings yet'}
              </Text>
            </View>
            {loadingProfile ? (
              <Text style={styles.loadingProfileText}>Loading profile...</Text>
            ) : (
              <>
                {shopProfile?.operating_hours_formatted && (
                  <View style={styles.profileInfoRow}>
                    <Text style={styles.profileIcon}>🕐</Text>
                    <Text style={styles.operatingHours}>
                      {shopProfile.operating_hours_formatted}
                    </Text>
                  </View>
                )}
                {shopProfile?.contact_number && (
                  <View style={styles.profileInfoRow}>
                    <Text style={styles.profileIcon}>📞</Text>
                    <Text style={styles.contactLabel}>{shopProfile.contact_number}</Text>
                  </View>
                )}
                {shopProfile?.location && (
                  <View style={styles.profileInfoRow}>
                    <Text style={styles.profileIcon}>📍</Text>
                    <Text style={styles.locationLabel} numberOfLines={2}>{shopProfile.location}</Text>
                  </View>
                )}
                {shopProfile?.distributor_name && (
                  <View style={styles.profileInfoRow}>
                    <Text style={styles.profileIcon}>👤</Text>
                    <Text style={styles.ownerLabel}>{shopProfile.distributor_name}</Text>
                  </View>
                )}
              </>
            )}
          </View>
        </View>
        <TouchableOpacity style={styles.messageButton} onPress={openMessageModal}>
          <Text style={styles.messageButtonText}>Message Seller</Text>
        </TouchableOpacity>
      </View>
      <FlatList
        data={localContainers}
        keyExtractor={container => String(container.container_id)}
        renderItem={renderGallon}
        numColumns={numColumns}
        contentContainerStyle={styles.gridContainer}
        showsVerticalScrollIndicator={false}
      />
      <TouchableOpacity style={styles.cartFab} onPress={() => navigation.navigate('Cart')}>
        <Text style={styles.cartFabIcon}>🛒</Text>
      </TouchableOpacity>

      {/* Message Modal */}
      <Modal
        visible={messageModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setMessageModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Message {shop.shop_name}</Text>
              <TouchableOpacity
                style={styles.closeButton}
                onPress={() => setMessageModalVisible(false)}
              >
                <Text style={styles.closeButtonText}>✕</Text>
              </TouchableOpacity>
            </View>
            
            <View style={styles.messagesContainer}>
              {loadingMessages ? (
                <Text style={styles.loadingText}>Loading messages...</Text>
              ) : (
                messageLog.map((message, index) => (
                  <TouchableOpacity
                    key={index}
                    style={[
                      styles.messageBubble,
                      message.sender === 'consumer' ? styles.sentMessage : styles.receivedMessage,
                      selectedMessageId === message.id ? styles.selectedMessage : null
                    ]}
                    onLongPress={() => handleMessageLongPress(message)}
                    activeOpacity={0.7}
                  >
                    <Text style={styles.messageText}>{message.message}</Text>
                    <Text style={styles.messageTime}>
                      {new Date(message.sent_at).toLocaleTimeString()}
                    </Text>
                  </TouchableOpacity>
                ))
              )}
            </View>
            
            <View style={styles.messageInputContainer}>
              <TextInput
                style={styles.messageInput}
                value={messageText}
                onChangeText={setMessageText}
                placeholder="Type your message..."
                multiline
              />
              <TouchableOpacity style={styles.sendButton} onPress={sendMessage}>
                <Text style={styles.sendButtonText}>Send</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  fixedNavBar: {
    zIndex: 10,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  stickyShopName: {
    backgroundColor: '#fff',
    paddingVertical: 16,
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
    zIndex: 2,
  },
  shopHeader: {
    backgroundColor: '#fff',
    paddingVertical: 20,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
    zIndex: 2,
  },
  shopInfoContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  shopLogoContainer: {
    marginRight: 15,
  },
  shopImage: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#f0f0f0',
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  shopDetails: {
    flex: 1,
  },
  shopTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#000',
    textAlign: 'left',
    marginBottom: 4,
  },
  ratingContainer: {
    flexDirection: 'column',
    alignItems: 'flex-start',
    marginBottom: 4,
  },
  starRatingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  starIcon: {
    fontSize: 18,
    color: '#FFD700',
    marginRight: 2,
  },
  ratingStars: {
    fontSize: 16,
    color: '#FFD700',
    marginRight: 8,
  },
  ratingText: {
    fontSize: 12,
    color: '#999',
  },
  profileInfoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
    marginBottom: 2,
  },
  profileIcon: {
    fontSize: 14,
    marginRight: 6,
  },
  operatingHours: {
    fontSize: 12,
    color: '#999',
    flex: 1,
  },
  contactLabel: {
    fontSize: 12,
    color: '#999',
    flex: 1,
  },
  locationLabel: {
    fontSize: 12,
    color: '#3578C9',
    flex: 1,
  },
  ownerLabel: {
    fontSize: 12,
    color: '#666',
    flex: 1,
    fontStyle: 'italic',
  },
  loadingProfileText: {
    fontSize: 12,
    color: '#999',
    fontStyle: 'italic',
    marginTop: 4,
  },
  messageButton: {
    backgroundColor: '#3578C9',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 8,
    marginLeft: 15,
  },
  messageButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
  },
  gridContainer: {
    padding: CARD_MARGIN,
    backgroundColor: '#f7fafd',
    alignItems: 'center',
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 14,
    margin: CARD_MARGIN,
    width: CARD_WIDTH,
    alignItems: 'center',
    elevation: 3,
    shadowColor: '#3578C9',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.10,
    shadowRadius: 6,
  },
  productImg: {
    width: CARD_WIDTH - 20,
    height: CARD_WIDTH - 20,
    borderRadius: 12,
    backgroundColor: '#eaf6fa',
    marginBottom: 10,
  },
  gallonName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#222',
    marginBottom: 2,
    textAlign: 'center',
  },
  gallonType: {
    fontSize: 14,
    color: '#888',
    marginBottom: 2,
    textAlign: 'center',
  },
  gallonPrice: {
    fontSize: 18,
    color: '#3FE0E8',
    fontWeight: 'bold',
    marginBottom: 2,
    textAlign: 'center',
  },
  gallonStock: {
    fontSize: 13,
    color: '#888',
    marginBottom: 8,
    textAlign: 'center',
  },
  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
    width: '100%',
  },
  addCartBtn: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#3FE0E8',
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 12,
    marginRight: 6,
    flex: 1,
  },
  addCartText: {
    color: '#3FE0E8',
    fontWeight: 'bold',
    fontSize: 14,
    textAlign: 'center',
  },
  buyNowBtn: {
    backgroundColor: '#3FE0E8',
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 12,
    flex: 1,
  },
  buyNowText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 14,
    textAlign: 'center',
  },
  cartFab: {
    position: 'absolute',
    bottom: 20,
    right: 20,
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#3FE0E8',
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 8,
  },
  cartFabIcon: {
    fontSize: 24,
    color: '#fff',
  },
  // Message modal styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    height: '70%',
    padding: 20,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
    paddingBottom: 15,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
  },
  closeButton: {
    padding: 5,
  },
  closeButtonText: {
    fontSize: 20,
    color: '#666',
  },
  messagesContainer: {
    flex: 1,
    marginBottom: 20,
  },
  loadingText: {
    textAlign: 'center',
    color: '#666',
    marginTop: 20,
  },
  messageBubble: {
    maxWidth: '80%',
    padding: 12,
    borderRadius: 15,
    marginBottom: 10,
  },
  sentMessage: {
    backgroundColor: '#3578C9',
    alignSelf: 'flex-end',
  },
  receivedMessage: {
    backgroundColor: '#f0f0f0',
    alignSelf: 'flex-start',
  },
  messageText: {
    fontSize: 14,
    color: '#333',
    marginBottom: 4,
  },
  messageTime: {
    fontSize: 11,
    color: '#666',
    textAlign: 'right',
  },
  messageInputContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    borderTopWidth: 1,
    borderTopColor: '#e0e0e0',
    paddingTop: 15,
  },
  messageInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 20,
    paddingHorizontal: 15,
    paddingVertical: 10,
    marginRight: 10,
    maxHeight: 100,
  },
  sendButton: {
    backgroundColor: '#3578C9',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 20,
  },
  sendButtonText: {
    color: '#fff',
    fontWeight: 'bold',
  },
  selectedMessage: {
    opacity: 0.7,
    borderWidth: 2,
    borderColor: '#ff4444',
  },
}); 