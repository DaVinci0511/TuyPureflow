import React, { useEffect, useState, useRef } from 'react';
import { View, Text, TextInput, StyleSheet, ScrollView, TouchableOpacity, Modal, Alert, ActivityIndicator, Image, Platform } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { API_BASE_URL } from '../config/api';

export default function OnsiteOrderingScreen({ route, navigation }) {
  const distributor = route?.params?.distributor;
  const backPressingRef = useRef(false);
  const [containers, setContainers] = useState([]);
  const [selectedContainer, setSelectedContainer] = useState(null);
  const [quantity, setQuantity] = useState('1');
  const [purchaseType, setPurchaseType] = useState('with_container'); // 'with_container' or 'refill'
  const [orderModalVisible, setOrderModalVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [shopId, setShopId] = useState(null);
  const [onsiteOrders, setOnsiteOrders] = useState([]);
  const [loadingOrders, setLoadingOrders] = useState(false);
  const alertShownRef = useRef(false);

  useEffect(() => {
    if (distributor?.distributor_id) {
      // Fetch shop_id for this distributor
      fetch(`${API_BASE_URL}/get_shop_id.php?distributor_id=${distributor.distributor_id}`)
        .then(res => res.json())
        .then(data => {
          if (data.success && data.shop_id) {
            setShopId(data.shop_id);
          }
        })
        .catch(err => {
          setError('Failed to fetch shop information');
        });
    }
  }, [distributor]);

  useEffect(() => {
    if (shopId) {
      loadContainers();
      loadOnsiteOrders();
    }
  }, [shopId]);

  const loadOnsiteOrders = async () => {
    if (!shopId) return;
    setLoadingOrders(true);
    try {
      const response = await fetch(`${API_BASE_URL}/onsite_order.php?shop_id=${shopId}`);
      const data = await response.json();
      
      if (data.success && data.orders) {
        setOnsiteOrders(data.orders.slice(0, 20)); // Show last 20 orders
      }
    } catch (err) {
      console.error('Failed to load onsite orders:', err);
    } finally {
      setLoadingOrders(false);
    }
  };

  const loadContainers = async () => {
    if (!shopId) return;
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/container.php?shop_id=${shopId}`);
      const data = await response.json();
      
      if (data.success) {
        setContainers(data.containers.map(container => ({
          id: container.container_id,
          name: container.container_name || container.Container_Name,
          container_type: container.container_type,
          price_with_container: (container.price_with_container !== undefined && container.price_with_container !== null)
            ? parseFloat(container.price_with_container) || 0
            : 0,
          price_refill: (container.price_refill !== undefined && container.price_refill !== null)
            ? parseFloat(container.price_refill) || 0
            : 0,
          price: (container.price_with_container !== undefined && container.price_with_container !== null)
            ? parseFloat(container.price_with_container) || 0
            : (container.price !== undefined && container.price !== null)
              ? parseFloat(container.price) || 0
              : 0,
          stock: parseInt(container.stock_quantity) || 0,
          image_path: container.image_path || null,
          image_base64: container.image_base64 || null
        })));
      } else {
        setError(data.error || 'Failed to load containers');
      }
    } catch (err) {
      setError('Network error: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const showErrorOnce = (message) => {
    if (alertShownRef.current) return;
    alertShownRef.current = true;
    Alert.alert('Error', message);
    setTimeout(() => { alertShownRef.current = false; }, 3000);
  };

  const handleSelectContainer = (container) => {
    setSelectedContainer(container);
    setPurchaseType('with_container'); // Reset to default
    setQuantity('1'); // Reset quantity
    setOrderModalVisible(true);
  };

  const handlePlaceOrder = async () => {
    if (!selectedContainer) {
      showErrorOnce('Please select a container');
      return;
    }

    const qty = Number(quantity);
    if (!qty || qty <= 0) {
      showErrorOnce('Please enter a valid quantity');
      return;
    }
    if (qty > selectedContainer.stock) {
      showErrorOnce(`Invalid quantity. Available stock: ${selectedContainer.stock}`);
      return;
    }
    // Get price based on purchase type
    const unitPrice = purchaseType === 'refill' 
      ? (selectedContainer.price_refill || 0)
      : (selectedContainer.price_with_container || selectedContainer.price || 0);
    
    if (!unitPrice || isNaN(unitPrice) || unitPrice <= 0) {
      showErrorOnce(`Invalid price for ${purchaseType === 'refill' ? 'refill' : 'with container'}`);
      return;
    }

    const totalAmount = unitPrice * qty;

    // Show confirmation dialog
    Alert.alert(
      'Confirm Order',
      `Please review your order details:\n\n` +
      `Container: ${selectedContainer.name}\n` +
      `Type: ${selectedContainer.container_type || 'Container'}\n` +
      `Purchase Type: ${purchaseType === 'refill' ? 'Refill' : 'With Container'}\n` +
      `Quantity: ${qty} unit(s)\n` +
      `Price per unit: ${formatCurrency(unitPrice)}\n` +
      `Total Amount: ${formatCurrency(totalAmount)}\n\n` +
      `Do you want to proceed with this order?`,
      [
        {
          text: 'Cancel',
          style: 'cancel',
          onPress: () => {
            // User cancelled, do nothing
          }
        },
        {
          text: 'Confirm Order',
          style: 'default',
          onPress: async () => {
            // User confirmed, proceed with order placement
            setLoading(true);
            try {
              const response = await fetch(`${API_BASE_URL}/onsite_order.php`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  shop_id: shopId,
                  container_id: selectedContainer.id,
                  quantity: qty,
                  price: unitPrice,
                  total_amount: totalAmount,
                  purchase_type: purchaseType
                })
              });

              const responseText = await response.text();
              let result;
              try {
                result = JSON.parse(responseText);
              } catch (parseError) {
                console.error('Failed to parse response:', responseText);
                showErrorOnce('Invalid response from server');
                setLoading(false);
                return;
              }

              if (result.success) {
                Alert.alert(
                  'Order Placed Successfully',
                  `Your onsite order has been recorded successfully!\n\n` +
                  `Order ID: ${result.onsite_order_id}\n` +
                  `Container: ${selectedContainer.name}\n` +
                  `Quantity: ${qty} unit(s)\n` +
                  `Total Amount: ${formatCurrency(totalAmount)}`,
                  [
                    {
                      text: 'OK',
                      onPress: () => {
                        setOrderModalVisible(false);
                        setSelectedContainer(null);
                        setQuantity('1');
                        setPurchaseType('with_container');
                        loadContainers(); // Refresh containers to update stock
                        loadOnsiteOrders(); // Refresh orders list
                      }
                    }
                  ]
                );
              } else {
                showErrorOnce(result.error || 'Failed to place order');
              }
            } catch (err) {
              console.error('Order placement error:', err);
              showErrorOnce('Network error: ' + err.message);
            } finally {
              setLoading(false);
            }
          }
        }
      ]
    );
  };

  // Customer selection is removed for onsite orders; no customer filtering is needed.

  const formatCurrency = (amount) => {
    return `₱${Number(amount || 0).toLocaleString('en-PH', { minimumFractionDigits: 2 })}`;
  };

  const handleBackPress = () => {
    if (backPressingRef.current) return;
    backPressingRef.current = true;
    navigation.goBack();
    setTimeout(() => {
      backPressingRef.current = false;
    }, 600);
  };

  return (
    <View style={styles.container}>
      <LinearGradient colors={["#3FE0E8", "#3578C9"]} style={styles.header}>
        <TouchableOpacity onPress={handleBackPress} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Onsite Ordering</Text>
      </LinearGradient>

      {error ? (
        <View style={styles.errorCard}>
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryButton} onPress={() => setError('')}>
            <Text style={styles.retryButtonText}>Dismiss</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      {loading && !orderModalVisible ? (
        <View style={styles.loadingCard}>
          <ActivityIndicator size="large" color="#3578C9" />
          <Text style={styles.loadingText}>Loading containers...</Text>
        </View>
      ) : null}

      <ScrollView style={styles.content} contentContainerStyle={{ paddingBottom: 40 }}>
        <View style={styles.card}>
          <Text style={styles.sectionHeader}>Available Containers</Text>
          {containers.length === 0 ? (
            <Text style={styles.emptyText}>No containers available</Text>
          ) : (
            containers.map((container) => (
              <TouchableOpacity
                key={container.id}
                style={[
                  styles.containerCard,
                  selectedContainer?.id === container.id && styles.containerCardSelected
                ]}
                onPress={() => handleSelectContainer(container)}
                activeOpacity={0.7}
              >
                {container.image_base64 ? (
                  <Image
                    source={{ uri: `data:image/jpeg;base64,${container.image_base64}` }}
                    style={styles.containerImage}
                  />
                ) : container.image_path ? (
                  <Image
                    source={{ uri: `${API_BASE_URL}/${container.image_path}` }}
                    style={styles.containerImage}
                  />
                ) : (
                  <View style={[styles.containerImage, styles.containerImagePlaceholder]}>
                    <Ionicons name="cube-outline" size={32} color="#3578C9" />
                  </View>
                )}
                <View style={styles.containerInfo}>
                  <Text style={styles.containerName}>{container.name}</Text>
                  <Text style={styles.containerType}>{container.container_type || 'Container'}</Text>
                  <View style={styles.containerDetails}>
                    <Text style={styles.containerPrice}>
                      {container.price && !isNaN(container.price) ? formatCurrency(container.price) : '₱0.00'}
                    </Text>
                    <Text style={[styles.containerStock, container.stock === 0 && styles.containerStockEmpty]}>
                      Stock: {container.stock}
                    </Text>
                  </View>
                </View>
                <Ionicons name="chevron-forward" size={24} color="#3578C9" />
              </TouchableOpacity>
            ))
          )}
        </View>

        {/* Recent Onsite Orders Section */}
        <View style={styles.card}>
          <Text style={styles.sectionHeader}>Recent Onsite Orders</Text>
          {loadingOrders ? (
            <ActivityIndicator size="small" color="#3578C9" style={{ marginVertical: 20 }} />
          ) : onsiteOrders.length === 0 ? (
            <Text style={styles.emptyText}>No onsite orders yet</Text>
          ) : (
            <>
              <Text style={styles.ordersCount}>Total: {onsiteOrders.length} order{onsiteOrders.length !== 1 ? 's' : ''}</Text>
              {onsiteOrders.map((order, index) => {
                const orderDate = order.order_date ? new Date(order.order_date) : null;
                const formattedDate = orderDate 
                  ? orderDate.toLocaleDateString('en-US', { 
                      month: 'short', 
                      day: 'numeric', 
                      year: 'numeric',
                      hour: 'numeric',
                      minute: '2-digit'
                    })
                  : 'No date';
                
                return (
                  <View key={order.onsite_order_id || index} style={styles.orderRow}>
                    <View style={styles.orderRowLeft}>
                      <Text style={styles.orderId}>#{order.onsite_order_id || 'N/A'}</Text>
                      <Text style={styles.orderDate}>{formattedDate}</Text>
                    </View>
                    <View style={styles.orderRowRight}>
                      <Text style={styles.orderQuantity}>Qty: {order.quantity || 0}</Text>
                      <Text style={styles.orderTotal}>{formatCurrency(order.total_amount || 0)}</Text>
                    </View>
                  </View>
                );
              })}
            </>
          )}
        </View>
      </ScrollView>

      {/* Order Modal */}
      <Modal
        visible={orderModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setOrderModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Place Order</Text>
              <TouchableOpacity onPress={() => setOrderModalVisible(false)}>
                <Ionicons name="close" size={24} color="#3578C9" />
              </TouchableOpacity>
            </View>

            {selectedContainer && (
              <View style={styles.selectedContainerInfo}>
                <Text style={styles.selectedContainerName}>{selectedContainer.name}</Text>
                <Text style={styles.selectedContainerStock}>Available: {selectedContainer.stock}</Text>
              </View>
            )}

            {/* Purchase Type Selection */}
            <View style={styles.purchaseTypeContainer}>
              <Text style={styles.inputLabel}>Purchase Type</Text>
              <View style={styles.purchaseTypeButtons}>
                <TouchableOpacity
                  style={[
                    styles.purchaseTypeButton,
                    purchaseType === 'with_container' && styles.purchaseTypeButtonActive
                  ]}
                  onPress={() => setPurchaseType('with_container')}
                >
                  <Text style={[
                    styles.purchaseTypeButtonText,
                    purchaseType === 'with_container' && styles.purchaseTypeButtonTextActive
                  ]}>
                    With Container
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[
                    styles.purchaseTypeButton,
                    purchaseType === 'refill' && styles.purchaseTypeButtonActive
                  ]}
                  onPress={() => setPurchaseType('refill')}
                >
                  <Text style={[
                    styles.purchaseTypeButtonText,
                    purchaseType === 'refill' && styles.purchaseTypeButtonTextActive
                  ]}>
                    Refill
                  </Text>
                </TouchableOpacity>
              </View>
              {selectedContainer && (
                <Text style={styles.priceInfo}>
                  Price: {formatCurrency(
                    purchaseType === 'refill' 
                      ? (selectedContainer.price_refill || 0)
                      : (selectedContainer.price_with_container || selectedContainer.price || 0)
                  )} each
                </Text>
              )}
            </View>

            <TextInput
              style={styles.input}
              placeholder="Quantity"
              keyboardType="numeric"
              value={quantity}
              onChangeText={setQuantity}
            />

            {selectedContainer && (
              <View style={styles.orderSummary}>
                <Text style={styles.orderSummaryText}>
                  Total: {formatCurrency(
                    (purchaseType === 'refill' 
                      ? (selectedContainer.price_refill || 0)
                      : (selectedContainer.price_with_container || selectedContainer.price || 0)
                    ) * (Number(quantity) || 0)
                  )}
                </Text>
              </View>
            )}

            <TouchableOpacity
              style={[styles.placeOrderButton, loading && styles.placeOrderButtonDisabled]}
              onPress={handlePlaceOrder}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.placeOrderButtonText}>Place Order</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Customer selection removed */}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f4f7fb',
  },
  header: {
    paddingTop: Platform.OS === 'ios' ? 50 : 32,
    paddingBottom: 20,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
  },
  backButton: {
    marginRight: 10,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
  },
  content: {
    flex: 1,
    padding: 20,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 18,
    padding: 20,
    marginBottom: 22,
    elevation: 3,
    shadowColor: '#3578C9',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.09,
    shadowRadius: 6,
  },
  sectionHeader: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#3578C9',
    marginBottom: 16,
    letterSpacing: 0.2,
  },
  containerCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f4f7fb',
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
    borderWidth: 2,
    borderColor: 'transparent',
  },
  containerCardSelected: {
    borderColor: '#3578C9',
    backgroundColor: '#eaf6fa',
  },
  containerImage: {
    width: 80,
    height: 80,
    borderRadius: 8,
    backgroundColor: '#f0f0f0',
    marginRight: 12,
  },
  containerImagePlaceholder: {
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#eaf6fa',
  },
  containerInfo: {
    flex: 1,
  },
  containerName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#222',
    marginBottom: 4,
  },
  containerType: {
    fontSize: 14,
    color: '#888',
    marginBottom: 6,
  },
  containerDetails: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  containerPrice: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#3578C9',
  },
  containerStock: {
    fontSize: 14,
    color: '#4CAF50',
    fontWeight: '600',
  },
  containerStockEmpty: {
    color: '#F44336',
  },
  emptyText: {
    textAlign: 'center',
    color: '#888',
    marginTop: 20,
    fontSize: 16,
  },
  errorCard: {
    backgroundColor: '#ffebee',
    borderRadius: 12,
    padding: 16,
    margin: 20,
    marginBottom: 0,
    borderLeftWidth: 4,
    borderLeftColor: '#f44336',
  },
  errorText: {
    color: '#c62828',
    fontSize: 14,
    marginBottom: 8,
  },
  retryButton: {
    backgroundColor: '#f44336',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 16,
    alignSelf: 'flex-start',
  },
  retryButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
  },
  loadingCard: {
    backgroundColor: '#e3f2fd',
    borderRadius: 12,
    padding: 20,
    margin: 20,
    alignItems: 'center',
  },
  loadingText: {
    color: '#1976d2',
    fontSize: 16,
    marginTop: 10,
    fontWeight: 'bold',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    maxHeight: '90%',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#3578C9',
  },
  selectedContainerInfo: {
    backgroundColor: '#eaf6fa',
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
  },
  selectedContainerName: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#222',
    marginBottom: 4,
  },
  selectedContainerPrice: {
    fontSize: 16,
    color: '#3578C9',
    fontWeight: '600',
    marginBottom: 4,
  },
  selectedContainerStock: {
    fontSize: 14,
    color: '#888',
  },
  orderTypeSelector: {
    flexDirection: 'row',
    marginBottom: 20,
    backgroundColor: '#eaf6fa',
    borderRadius: 12,
    padding: 4,
  },
  orderTypeButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  orderTypeButtonActive: {
    backgroundColor: '#3578C9',
  },
  orderTypeButtonText: {
    fontSize: 16,
    color: '#888',
    fontWeight: '600',
  },
  orderTypeButtonTextActive: {
    color: '#fff',
  },
  customerSelector: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#e0eaf0',
    borderRadius: 10,
    padding: Platform.OS === 'ios' ? 14 : 10,
    marginBottom: 16,
    backgroundColor: '#f4f7fb',
  },
  customerSelectorText: {
    fontSize: 16,
    color: '#222',
  },
  customerSelectorPlaceholder: {
    fontSize: 16,
    color: '#888',
  },
  input: {
    borderWidth: 1,
    borderColor: '#e0eaf0',
    borderRadius: 10,
    padding: Platform.OS === 'ios' ? 14 : 10,
    marginBottom: 16,
    fontSize: 16,
    backgroundColor: '#f4f7fb',
  },
  orderSummary: {
    backgroundColor: '#eaf6fa',
    borderRadius: 10,
    padding: 16,
    marginBottom: 20,
    alignItems: 'center',
  },
  orderSummaryText: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#3578C9',
  },
  placeOrderButton: {
    backgroundColor: '#3FE0E8',
    borderRadius: 12,
    paddingVertical: 16,
    alignItems: 'center',
    elevation: 2,
    shadowColor: '#3FE0E8',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
  },
  placeOrderButtonDisabled: {
    opacity: 0.6,
  },
  placeOrderButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
    letterSpacing: 0.5,
  },
  searchInput: {
    borderWidth: 1,
    borderColor: '#e0eaf0',
    borderRadius: 10,
    padding: Platform.OS === 'ios' ? 14 : 10,
    marginBottom: 16,
    fontSize: 16,
    backgroundColor: '#f4f7fb',
  },
  customerItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#e0eaf0',
  },
  customerItemContent: {
    flex: 1,
  },
  customerItemName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#222',
    marginBottom: 4,
  },
  customerItemEmail: {
    fontSize: 14,
    color: '#666',
    marginBottom: 2,
  },
  customerItemPhone: {
    fontSize: 14,
    color: '#888',
  },
  purchaseTypeContainer: {
    marginBottom: 16,
  },
  inputLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
    marginBottom: 8,
  },
  purchaseTypeButtons: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 8,
  },
  purchaseTypeButton: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: '#CFD8DC',
    backgroundColor: '#fff',
    alignItems: 'center',
  },
  purchaseTypeButtonActive: {
    backgroundColor: '#3578C9',
    borderColor: '#3578C9',
  },
  purchaseTypeButtonText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#607D8B',
  },
  purchaseTypeButtonTextActive: {
    color: '#fff',
  },
  priceInfo: {
    fontSize: 12,
    color: '#666',
    marginTop: 4,
  },
  ordersCount: {
    fontSize: 14,
    color: '#666',
    marginBottom: 12,
    fontWeight: '500',
  },
  orderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    backgroundColor: '#f4f7fb',
    borderRadius: 10,
    marginBottom: 8,
  },
  orderRowLeft: {
    flex: 1,
  },
  orderRowRight: {
    alignItems: 'flex-end',
  },
  orderId: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#3578C9',
    marginBottom: 4,
  },
  orderDate: {
    fontSize: 12,
    color: '#666',
  },
  orderQuantity: {
    fontSize: 12,
    color: '#666',
    marginBottom: 4,
  },
  orderTotal: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#3578C9',
  },
});
