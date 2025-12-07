import React, { useCallback, useEffect, useMemo, useState, useRef } from 'react';
import { View, Text, StyleSheet, ActivityIndicator, TouchableOpacity, Modal, FlatList, RefreshControl, AppState, TextInput, ScrollView, Image, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import ProfileHeader from './components/ProfileHeader';
import { API_BASE_URL } from '../config/api';
import * as ImagePicker from 'expo-image-picker';

const STATUS_FILTERS = ['All', 'Pending', 'Out for Delivery', 'Delivered', 'Cancelled'];
const RATING_FILTERS = ['All', 'Rate', 'Rated'];

// Map database status to display status
const normalizeStatus = (status) => {
  if (!status) return '';
  const normalized = status.toLowerCase().trim();
  // Map "Completed" from database to "Delivered" for display
  if (normalized === 'completed') return 'Delivered';
  return status; // Return as-is for others
};

// Map display status back to database status for filtering
const mapFilterToDbStatus = (filter) => {
  if (filter === 'Delivered') return 'Completed';
  return filter;
};

export default function MyPurchasesScreen({ route, user, navigation }) {
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [statusFilter, setStatusFilter] = useState('All');
  const [ratingFilter, setRatingFilter] = useState('All'); // New filter for Rate/Rated
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const refreshIntervalRef = useRef(null);
  const consumer = user || route?.params?.user;
  
  // Rating modal state
  const [ratingModalVisible, setRatingModalVisible] = useState(false);
  const [orderToRate, setOrderToRate] = useState(null);
  const [selectedRating, setSelectedRating] = useState(0);
  const [ratingComment, setRatingComment] = useState('');
  const [ratingPhoto, setRatingPhoto] = useState(null);
  const [ratingPhotoBase64, setRatingPhotoBase64] = useState(null);
  const [submittingRating, setSubmittingRating] = useState(false);

  // Rapid-click protection
  const isMountedRef = useRef(true);
  const fetchLockRef = useRef(false);
  const ratingLockRef = useRef(false);
  const lastActionTimeRef = useRef(0);

  // Cleanup on unmount
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      fetchLockRef.current = false;
      ratingLockRef.current = false;
      if (refreshIntervalRef.current) {
        clearInterval(refreshIntervalRef.current);
      }
    };
  }, []);

  const fetchOrders = useCallback(
    async (showLoader = true) => {
      if (!consumer?.consumer_id || !isMountedRef.current || fetchLockRef.current) return;
      
      fetchLockRef.current = true;
      if (showLoader && isMountedRef.current) {
        setLoading(true);
      }
      if (isMountedRef.current) {
      setError(null);
      }
      
      try {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10000);
        
        const response = await fetch(`${API_BASE_URL}/get_orders.php?consumer_id=${consumer.consumer_id}`, {
          signal: controller.signal
        });
        clearTimeout(timeoutId);
        
        if (controller.signal.aborted || !isMountedRef.current) return;
        
        const text = await response.text();
        const data = text ? JSON.parse(text) : { success: false, message: 'Empty response' };
        if (data.success && isMountedRef.current) {
          setOrders(Array.isArray(data.orders) ? data.orders : []);
        } else if (isMountedRef.current) {
          setError(data.message || 'Failed to fetch orders');
        }
      } catch (err) {
        if (err.name === 'AbortError') return;
        console.log('Fetch orders error:', err);
        if (isMountedRef.current) {
        setError('Network error');
        }
      } finally {
        if (isMountedRef.current) {
        if (showLoader) {
          setLoading(false);
        }
        setRefreshing(false);
        }
        fetchLockRef.current = false;
      }
    },
    [consumer?.consumer_id]
  );

  useEffect(() => {
    if (consumer?.consumer_id) {
      fetchOrders(true);
    }
  }, [consumer, fetchOrders]);

  // Refetch whenever screen gains focus (e.g., after checkout)
  useEffect(() => {
    const unsubscribe = navigation?.addListener?.('focus', () => {
      fetchOrders(false);
    });
    return unsubscribe;
  }, [fetchOrders, navigation]);

  // Auto-refresh active orders periodically (every 15 seconds)
  useEffect(() => {
    if (!consumer?.consumer_id) return;

    const hasActiveOrders = orders.some(order => {
      const status = (order.status || '').toLowerCase();
      return status === 'pending' || status === 'processing' || status === 'out for delivery';
    });

    if (hasActiveOrders) {
      // Refresh every 15 seconds if there are active orders
      refreshIntervalRef.current = setInterval(() => {
        fetchOrders(false);
      }, 15000);
    }

    return () => {
      if (refreshIntervalRef.current) {
        clearInterval(refreshIntervalRef.current);
        refreshIntervalRef.current = null;
      }
    };
  }, [orders, consumer?.consumer_id, fetchOrders]);

  // Refresh when app comes to foreground
  useEffect(() => {
    const handleAppStateChange = (nextAppState) => {
      if (nextAppState === 'active' && consumer?.consumer_id) {
        fetchOrders(false);
      }
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => subscription?.remove();
  }, [consumer?.consumer_id, fetchOrders]);

  const filteredOrders = useMemo(() => {
    let filtered = orders;
    
    // Apply rating filter FIRST (has priority over status filter)
    if (ratingFilter === 'Rate') {
      // Show ALL delivered/completed orders that haven't been rated (ignore status filter)
      filtered = filtered.filter(order => {
        const status = (order.status || '').toLowerCase().trim();
        const isDelivered = status === 'completed' || status === 'delivered';
        // has_rating should be explicitly false, null, or undefined (not truthy)
        const notRated = !order.has_rating || order.has_rating === false || order.has_rating === null || order.has_rating === undefined;
        const result = isDelivered && notRated;
        return result;
      });
    } else if (ratingFilter === 'Rated') {
      // Show only orders that have been rated (has_rating must be explicitly true)
      filtered = filtered.filter(order => order.has_rating === true);
      // Then apply status filter if not "All"
      if (statusFilter !== 'All') {
    const dbStatus = mapFilterToDbStatus(statusFilter);
        filtered = filtered.filter(order => {
      const orderStatus = (order.status || '').toLowerCase();
      const filterStatus = dbStatus.toLowerCase();
      return orderStatus === filterStatus;
    });
      }
    } else {
      // No rating filter - apply status filter normally
      if (statusFilter !== 'All') {
        const dbStatus = mapFilterToDbStatus(statusFilter);
        filtered = filtered.filter(order => {
          const orderStatus = (order.status || '').toLowerCase();
          const filterStatus = dbStatus.toLowerCase();
          return orderStatus === filterStatus;
        });
      }
    }
    
    return filtered;
  }, [orders, statusFilter, ratingFilter]);

  const stats = useMemo(() => {
    const normalize = (status) => (status || '').toLowerCase();
    return orders.reduce((acc, order) => {
      const status = normalize(order.status);
      if (status === 'pending') acc.pending += 1;
      else if (status === 'completed' || status === 'delivered') acc.delivered += 1; // Map Completed to Delivered
      else if (status === 'cancelled') acc.cancelled += 1;
      else if (status === 'out for delivery') acc.outForDelivery += 1;
      return acc;
    }, {
      total: orders.length,
      pending: 0,
      delivered: 0,
      cancelled: 0,
      outForDelivery: 0,
    });
  }, [orders]);

  const statusColorMap = {
    pending: '#FFA000',
    delivered: '#4CAF50',
    completed: '#4CAF50', // Map Completed to same color as Delivered
    cancelled: '#E53935',
    'out for delivery': '#00ACC1',
    processing: '#FFA000',
  };

  const getStatusColor = (status) => {
    const normalized = (status || '').toLowerCase();
    // Map Completed to Delivered color
    if (normalized === 'completed') return '#4CAF50';
    return statusColorMap[normalized] || '#3578C9';
  };

  // Display status text (map Completed to Delivered)
  const getDisplayStatus = (status) => {
    return normalizeStatus(status);
  };
  const formatCurrency = (value) => {
    const num = Number(value) || 0;
    return `₱${num.toLocaleString('en-PH', { minimumFractionDigits: 2 })}`;
  };

  const formatDate = (dateStr) => {
    if (!dateStr) return 'N/A';
    const date = new Date(dateStr);
    if (isNaN(date)) return dateStr;
    return date.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' });
  };

  // Check if order is completed/delivered and can be rated
  const canRateOrder = (order) => {
    const status = (order.status || '').toLowerCase();
    return status === 'completed' || status === 'delivered';
  };

  // Open rating modal
  const handleOpenRating = (order) => {
    setOrderToRate(order);
    setSelectedRating(order.rating_value || 0);
    setRatingComment('');
    setRatingPhoto(null);
    setRatingPhotoBase64(null);
    setRatingModalVisible(true);
  };

  // Pick photo for rating
  const handlePickRatingPhoto = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      Alert.alert('Permission Required', 'Please grant permission to access your photos.');
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      allowsEditing: true,
      aspect: [4, 3],
      quality: 0.8,
      base64: true,
    });

    if (!result.canceled && result.assets[0]) {
      // Store URI for preview
      setRatingPhoto(result.assets[0].uri);
      // Store base64 for submission (already provided by ImagePicker with base64: true)
      if (result.assets[0].base64) {
        setRatingPhotoBase64(`data:image/jpeg;base64,${result.assets[0].base64}`);
      } else {
        // Fallback only if base64 is not provided
        setRatingPhotoBase64(null);
      }
    }
  };

  // Submit rating
  const handleSubmitRating = async () => {
    if (!isMountedRef.current || ratingLockRef.current || submittingRating) return false;
    
    const now = Date.now();
    if (now - lastActionTimeRef.current < 1000) return false; // Debounce 1 second
    
    // Use selectedOrder if orderToRate is not set (when rating from modal)
    const order = orderToRate || selectedOrder;
    
    if (selectedRating === 0) {
      Alert.alert('Rating Required', 'Please select a rating (1-5 stars).');
      return false;
    }

    if (!ratingComment.trim()) {
      Alert.alert('Comment Required', 'Please add a comment to your rating.');
      return false;
    }

    if (!order || !consumer?.consumer_id || !order.shop_id) {
      Alert.alert('Error', 'Missing order information.');
      return false;
    }

    ratingLockRef.current = true;
    lastActionTimeRef.current = now;
    
    if (isMountedRef.current) {
    setSubmittingRating(true);
    }

    try {
      // Use stored base64 from ImagePicker (no file reading needed)
      const photoBase64 = ratingPhotoBase64 || null;

      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30000);

      const response = await fetch(`${API_BASE_URL}/submit_order_rating.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          order_id: order.order_id,
          shop_id: order.shop_id,
          consumer_id: consumer.consumer_id,
          rating: selectedRating,
          comment: ratingComment.trim(),
          photo: photoBase64,
        }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      
      if (controller.signal.aborted || !isMountedRef.current) {
        ratingLockRef.current = false;
        return false;
      }

      const result = await response.json();
      if (result.success && isMountedRef.current) {
        Alert.alert('Success', 'Thank you for your rating!');
        setRatingModalVisible(false);
        // Reset rating form
        setSelectedRating(0);
        setRatingComment('');
        setRatingPhoto(null);
        setRatingPhotoBase64(null);
        // Refresh orders to update rating status
        fetchOrders(false);
        ratingLockRef.current = false;
        return true;
      } else if (isMountedRef.current) {
        Alert.alert('Error', result.error || 'Failed to submit rating. Please try again.');
        ratingLockRef.current = false;
        return false;
      }
    } catch (error) {
      if (error.name === 'AbortError') {
        Alert.alert('Error', 'Request timeout. Please try again.');
      } else {
      console.error('Error submitting rating:', error);
      Alert.alert('Error', 'Network error. Please try again.');
      }
      ratingLockRef.current = false;
      return false;
    } finally {
      if (isMountedRef.current) {
      setSubmittingRating(false);
      }
    }
  };

  if (!consumer?.consumer_id) {
    return (
      <View style={styles.screen}>
        <ProfileHeader title="My Purchases" navigation={navigation} />
        <View style={styles.loadingState}>
          <Text style={{ color: '#fff', fontWeight: '600' }}>Please sign in to view your purchases.</Text>
        </View>
      </View>
    );
  }

  if (loading) return (
    <View style={styles.screen}>
      <ProfileHeader title="My Purchases" navigation={navigation} />
      <View style={styles.loadingState}>
        <ActivityIndicator size="large" color="#3FE0E8" />
        <Text style={styles.loadingText}>Fetching your purchases...</Text>
      </View>
    </View>
  );
  if (error) return (
    <View style={styles.screen}>
      <ProfileHeader title="My Purchases" navigation={navigation} />
      <View style={styles.loadingState}>
        <Text style={{ color: 'red', margin: 20 }}>{error}</Text>
      </View>
    </View>
  );

  return (
    <View style={styles.screen}>
      <ProfileHeader title="My Purchases" navigation={navigation} />
      <View style={styles.container}>

      <View style={styles.summaryCard}>
        <View style={styles.summaryTop}>
          <Text style={styles.summaryLabel}>Total Orders</Text>
          <Text style={styles.summaryValue}>{stats.total}</Text>
        </View>
        <View style={styles.summaryRow}>
          <View style={styles.summaryStat}>
            <Text style={styles.summaryLabel}>Delivered</Text>
            <Text style={[styles.summaryValueSmall, { color: '#4CAF50' }]}>{stats.delivered}</Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryStat}>
            <Text style={styles.summaryLabel}>Pending</Text>
            <Text style={[styles.summaryValueSmall, { color: '#FFA000' }]}>{stats.pending}</Text>
          </View>
          <View style={styles.summaryDivider} />
          <View style={styles.summaryStat}>
            <Text style={styles.summaryLabel}>Out for Delivery</Text>
            <Text style={[styles.summaryValueSmall, { color: '#00ACC1' }]}>{stats.outForDelivery}</Text>
          </View>
        </View>
      </View>

      <FlatList
        data={filteredOrders}
        keyExtractor={(item) => String(item.order_id)}
        ListHeaderComponent={
          <View style={styles.filterSection}>
            <View style={styles.filterRow}>
              {STATUS_FILTERS.map(status => (
                <TouchableOpacity
                  key={status}
                  style={[styles.filterChip, statusFilter === status && styles.filterChipActive]}
                  onPress={() => setStatusFilter(status)}
                >
                  <Text style={[styles.filterChipText, statusFilter === status && styles.filterChipTextActive]}>
                    {status}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={[styles.filterRow, { marginTop: 8 }]}>
              {RATING_FILTERS.map(filter => (
                <TouchableOpacity
                  key={filter}
                  style={[styles.filterChip, ratingFilter === filter && styles.filterChipActive]}
                  onPress={() => setRatingFilter(filter)}
                >
                  <Text style={[styles.filterChipText, ratingFilter === filter && styles.filterChipTextActive]}>
                    {filter}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>
        }
        renderItem={({ item: order }) => (
          <TouchableOpacity
            style={styles.orderCard}
            onPress={() => {
              // Always show order details first
              setSelectedOrder(order);
            }}
          >
            <View style={styles.cardHeader}>
              <View>
                <Text style={styles.orderHeader}>Order #{order.order_id}</Text>
                <Text style={styles.orderDate}>{formatDate(order.date || order.order_date || order.created_at)}</Text>
              </View>
              <View style={[styles.statusBadge, { backgroundColor: `${getStatusColor(order.status)}22` }]}>
                <Text style={[styles.statusText, { color: getStatusColor(order.status) }]}>
                  {getDisplayStatus(order.status) || 'N/A'}
                </Text>
              </View>
            </View>

            <View style={styles.cardBody}>
              <View style={styles.cardRow}>
                <Ionicons name="pricetag-outline" size={18} color="#3578C9" />
                <Text style={styles.cardRowLabel}>Total</Text>
                <Text style={styles.cardRowValue}>{formatCurrency(order.total || order.total_amount || order.total_price)}</Text>
              </View>
              <View style={styles.cardRow}>
                <Ionicons name="cube-outline" size={18} color="#3578C9" />
                <Text style={styles.cardRowLabel}>Items</Text>
                <Text style={styles.cardRowValue}>{order.items ? order.items.length : 0}</Text>
              </View>
            </View>

            {order.items && order.items.length > 0 && (
            <View style={styles.itemsWrap}>
              {order.items.map((item, itemIndex) => (
                  <View
                  key={`${order.order_id}-summary-item-${itemIndex}`}
                    style={styles.itemChip}
                  >
                    <Text style={styles.itemChipText}>
                      {item.item_name || item.name} × {item.quantity}
                    </Text>
                    <Text style={styles.itemChipPrice}>{formatCurrency(item.price)}</Text>
                  </View>
                ))}
              </View>
            )}

            <View style={styles.cardFooter}>
              <Text style={styles.footerHint}>Tap to view order details</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {canRateOrder(order) && (
                  <View style={[styles.rateButton, order.has_rating && styles.ratedButton]}>
                    <Ionicons 
                      name={order.has_rating ? "star" : "star-outline"} 
                      size={16} 
                      color={order.has_rating ? "#FFA000" : "#3578C9"} 
                    />
                    <Text style={[styles.rateButtonText, order.has_rating && styles.ratedButtonText]}>
                      {order.has_rating ? 'Rated' : 'Rate'}
                    </Text>
                  </View>
                )}
              <Ionicons name="chevron-forward" size={18} color="#B0BEC5" />
              </View>
            </View>
          </TouchableOpacity>
        )}
        ListEmptyComponent={
          <View style={styles.emptyFilterState}>
            <Ionicons name="search-outline" size={32} color="#B0BEC5" />
            <Text style={styles.emptyFilterTitle}>
              {ratingFilter === 'Rate' 
                ? 'No orders available for rating' 
                : ratingFilter === 'Rated'
                ? 'No rated orders'
                : statusFilter === 'All'
                ? 'No orders'
                : `No ${statusFilter.toLowerCase()} orders`}
            </Text>
            <Text style={styles.emptyFilterSub}>
              {ratingFilter === 'Rate' 
                ? 'Delivered orders will appear here for you to rate.' 
                : 'Try another filter or place a new purchase.'}
            </Text>
          </View>
        }
        contentContainerStyle={filteredOrders.length === 0 && styles.noResultContainer}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => {
            setRefreshing(true);
            fetchOrders(false);
          }} tintColor="#3FE0E8" colors={['#3FE0E8']} />
        }
      />
      <Modal visible={!!selectedOrder} animationType="slide" transparent onRequestClose={() => {
        setSelectedOrder(null);
        // Reset rating form when closing
        setSelectedRating(0);
        setRatingComment('');
        setRatingPhoto(null);
      }}>
        <View style={styles.modalBg}>
          <View style={styles.modalCardWrapper}>
            <ScrollView contentContainerStyle={styles.modalCardScrollable} showsVerticalScrollIndicator={false}>
            {selectedOrder && (
              <>
                <View style={styles.orderHeaderCompact}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.modalTitleCompact}>Order #{selectedOrder.order_id}</Text>
                    <Text style={styles.modalDateCompact}>{new Date(selectedOrder.order_date || selectedOrder.created_at).toLocaleDateString()}</Text>
                  </View>
                  <View style={[styles.statusBadgeCompact, { backgroundColor: `${getStatusColor(selectedOrder.status)}22` }]}>
                    <Text style={[styles.statusTextCompact, { color: getStatusColor(selectedOrder.status) }]}>
                    {getDisplayStatus(selectedOrder.status)}
                  </Text>
                  </View>
                </View>

                <View style={styles.modalSummaryCompact}>
                  <View>
                    <Text style={styles.modalSummaryLabelCompact}>Total Paid</Text>
                    <Text style={styles.modalSummaryValueCompact}>{formatCurrency(selectedOrder.total_amount || selectedOrder.total_price)}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    {(selectedOrder.items || []).map((item, itemIndex) => (
                      <View key={`${selectedOrder.order_id}-modal-item-${itemIndex}`} style={styles.modalItemRowCompact}>
                        <Text style={styles.itemNameCompact}>
                          {item.container_name || item.Container_Name || item.item_name || 'Item'} × {item.quantity}
                        </Text>
                        <Text style={styles.modalItemPriceCompact}>{formatCurrency(item.price || (item.total_amount || 0))}</Text>
                      </View>
                    ))}
                  </View>
                </View>

                {/* Rating Section - Inside Order Details Modal */}
                {canRateOrder(selectedOrder) && !selectedOrder.has_rating && (
                  <View style={styles.ratingSectionInModal}>
                    <Text style={styles.ratingSectionTitle}>Rate Your Order</Text>
                    
                    <View style={styles.ratingFieldContainer}>
                      <Text style={styles.ratingLabel}>Rating <Text style={styles.requiredStar}>*</Text></Text>
                      <View style={styles.starsContainerCentered}>
                        {[1, 2, 3, 4, 5].map((star) => (
                          <TouchableOpacity
                            key={star}
                            onPress={() => setSelectedRating(star)}
                            style={styles.starButton}
                            activeOpacity={0.7}
                          >
                            <Ionicons
                              name={star <= selectedRating ? "star" : "star-outline"}
                              size={36}
                              color={star <= selectedRating ? "#FFA000" : "#CFD8DC"}
                            />
                          </TouchableOpacity>
                        ))}
                    </View>
                  </View>

                    <View style={styles.ratingFieldContainer}>
                      <Text style={styles.ratingLabel}>Comment <Text style={styles.requiredStar}>*</Text></Text>
                      <View style={styles.commentInputWrapper}>
                        <TextInput
                          style={styles.ratingCommentInput}
                          placeholder="Share your experience..."
                          placeholderTextColor="#90A4AE"
                          multiline
                          numberOfLines={4}
                          value={ratingComment}
                          onChangeText={setRatingComment}
                          maxLength={255}
                        />
                      </View>
                      <Text style={styles.characterCount}>{ratingComment.length}/255</Text>
                    </View>

                    <View style={styles.ratingFieldContainer}>
                      <Text style={styles.ratingLabel}>Photo <Text style={styles.optionalText}>(Optional)</Text></Text>
                      <View style={styles.photoContainerWrapper}>
                        <TouchableOpacity 
                          style={styles.photoButton} 
                          onPress={handlePickRatingPhoto}
                          activeOpacity={0.8}
                        >
                          {ratingPhoto ? (
                            <View style={styles.photoPreviewContainer}>
                              <Image source={{ uri: ratingPhoto }} style={styles.ratingPhotoPreview} />
                              <TouchableOpacity
                                style={styles.removePhotoIconButton}
                                onPress={(e) => {
                                  e.stopPropagation();
                                  setRatingPhoto(null);
                          setRatingPhotoBase64(null);
                                }}
                              >
                                <Ionicons name="close-circle" size={24} color="#E53935" />
                              </TouchableOpacity>
                            </View>
                          ) : (
                            <View style={styles.photoPlaceholder}>
                              <Ionicons name="camera-outline" size={32} color="#3578C9" />
                              <Text style={styles.photoPlaceholderText}>Tap to Add Photo</Text>
                            </View>
                          )}
                        </TouchableOpacity>
                      </View>
                    </View>

                    <View style={styles.ratingActionsContainer}>
                      <TouchableOpacity
                        style={styles.ratingCloseButton}
                        onPress={() => {
                          setSelectedOrder(null);
                          // Reset rating form when closing
                          setSelectedRating(0);
                          setRatingComment('');
                          setRatingPhoto(null);
                          setRatingPhotoBase64(null);
                        }}
                        activeOpacity={0.8}
                      >
                        <Text style={styles.ratingCloseButtonText}>Close</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={[styles.ratingSubmitButtonInModal, submittingRating && styles.ratingSubmitButtonDisabled]}
                        onPress={async () => {
                          // Set orderToRate before submitting
                          setOrderToRate(selectedOrder);
                          const success = await handleSubmitRating();
                          // Close modal after successful submission
                          if (success) {
                            setSelectedOrder(null);
                            // Reset rating form
                            setSelectedRating(0);
                            setRatingComment('');
                            setRatingPhoto(null);
                          setRatingPhotoBase64(null);
                          }
                        }}
                        disabled={submittingRating}
                        activeOpacity={0.8}
                      >
                        {submittingRating ? (
                          <ActivityIndicator size="small" color="#fff" />
                        ) : (
                          <Text style={styles.ratingSubmitButtonText}>Submit Rating</Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
                
                {canRateOrder(selectedOrder) && selectedOrder.has_rating && (
                  <View style={[styles.ratedButton, { marginTop: 20, alignSelf: 'center', paddingHorizontal: 24, paddingVertical: 12 }]}>
                    <Ionicons name="star" size={20} color="#FFA000" />
                    <Text style={[styles.ratedButtonText, { fontSize: 16 }]}>Already Rated</Text>
                  </View>
                )}
                
                {(!canRateOrder(selectedOrder) || selectedOrder.has_rating) && (
                  <View style={styles.modalActionsContainer}>
                    <TouchableOpacity 
                      style={styles.closeBtn} 
                      onPress={() => {
                        setSelectedOrder(null);
                        // Reset rating form when closing
                        setSelectedRating(0);
                        setRatingComment('');
                        setRatingPhoto(null);
                      }}
                    >
                  <Text style={styles.closeBtnText}>Close</Text>
                </TouchableOpacity>
                  </View>
                )}
              </>
            )}
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Rating Modal */}
      <Modal visible={ratingModalVisible} animationType="slide" transparent onRequestClose={() => setRatingModalVisible(false)}>
        <View style={styles.modalBg}>
          <ScrollView contentContainerStyle={styles.ratingModalCard}>
            <Text style={styles.ratingModalTitle}>Rate Your Order</Text>
            {orderToRate && (
              <Text style={styles.ratingModalSubtitle}>Order #{orderToRate.order_id}</Text>
            )}
            
            <Text style={styles.ratingLabel}>Rating *</Text>
            <View style={styles.starsContainer}>
              {[1, 2, 3, 4, 5].map((star) => (
                <TouchableOpacity
                  key={star}
                  onPress={() => setSelectedRating(star)}
                  style={styles.starButton}
                >
                  <Ionicons
                    name={star <= selectedRating ? "star" : "star-outline"}
                    size={40}
                    color={star <= selectedRating ? "#FFA000" : "#B0BEC5"}
                  />
                </TouchableOpacity>
              ))}
            </View>

            <Text style={styles.ratingLabel}>Comment *</Text>
            <TextInput
              style={styles.ratingCommentInput}
              placeholder="Share your experience..."
              placeholderTextColor="#90A4AE"
              multiline
              numberOfLines={4}
              value={ratingComment}
              onChangeText={setRatingComment}
              maxLength={255}
            />

            <Text style={styles.ratingLabel}>Photo (Optional)</Text>
            <TouchableOpacity style={styles.photoButton} onPress={handlePickRatingPhoto}>
              {ratingPhoto ? (
                <Image source={{ uri: ratingPhoto }} style={styles.ratingPhotoPreview} />
              ) : (
                <View style={styles.photoPlaceholder}>
                  <Ionicons name="camera-outline" size={32} color="#3578C9" />
                  <Text style={styles.photoPlaceholderText}>Add Photo</Text>
                </View>
              )}
            </TouchableOpacity>
            {ratingPhoto && (
              <TouchableOpacity
                style={styles.removePhotoButton}
                onPress={() => setRatingPhoto(null)}
              >
                <Text style={styles.removePhotoText}>Remove Photo</Text>
              </TouchableOpacity>
            )}

            <View style={styles.ratingModalButtons}>
              <TouchableOpacity
                style={[styles.ratingModalButton, styles.ratingCancelButton]}
                onPress={() => setRatingModalVisible(false)}
                disabled={submittingRating}
              >
                <Text style={styles.ratingCancelButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.ratingModalButton, styles.ratingSubmitButton, submittingRating && styles.ratingSubmitButtonDisabled]}
                onPress={handleSubmitRating}
                disabled={submittingRating}
              >
                {submittingRating ? (
                  <ActivityIndicator size="small" color="#fff" />
                ) : (
                  <Text style={styles.ratingSubmitButtonText}>Submit</Text>
                )}
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </Modal>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: '#3578C9',
  },
  container: {
    flex: 1,
    backgroundColor: '#F4F7FB',
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  loadingState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#F4F7FB',
  },
  loadingText: {
    marginTop: 10,
    color: '#607D8B',
  },
  emptyState: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  emptyTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginTop: 12,
    color: '#455A64',
  },
  emptySub: {
    color: '#78909C',
    marginTop: 4,
  },
  emptyFilterState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    paddingHorizontal: 20,
  },
  emptyFilterTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    marginTop: 12,
    color: '#455A64',
  },
  emptyFilterSub: {
    color: '#78909C',
    marginTop: 4,
    fontSize: 14,
    textAlign: 'center',
  },
  noResultContainer: {
    flexGrow: 1,
  },
  summaryCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 16,
    marginBottom: 16,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 6,
  },
  summaryTop: {
    alignItems: 'center',
    marginBottom: 12,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  summaryStat: {
    flex: 1,
    alignItems: 'center',
  },
  summaryLabel: {
    fontSize: 12,
    color: '#78909C',
  },
  summaryValue: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#1E88E5',
    marginTop: 4,
  },
  summaryValueSmall: {
    fontSize: 18,
    fontWeight: 'bold',
  },
  summaryDivider: {
    width: 1,
    height: 32,
    backgroundColor: '#ECEFF1',
  },
  filterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  filterSection: {
    marginBottom: 16,
  },
  filterChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: 20,
    backgroundColor: '#E0F2F1',
    marginHorizontal: 6,
  },
  filterChipActive: {
    backgroundColor: '#3FE0E8',
  },
  filterChipText: {
    color: '#009688',
    fontWeight: '600',
    textAlign: 'center',
    fontSize: 12,
    lineHeight: 16,
  },
  filterChipTextActive: {
    color: '#fff',
  },
  orderCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 18,
    marginBottom: 16,
    elevation: 2,
    shadowColor: '#3578C9',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  orderHeader: {
    fontWeight: 'bold',
    fontSize: 16,
    marginBottom: 4,
    color: '#3578C9',
  },
  orderDate: {
    color: '#90A4AE',
    fontSize: 12,
  },
  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 14,
  },
  statusText: {
    fontWeight: '600',
    fontSize: 12,
    textTransform: 'uppercase',
  },
  cardBody: {
    backgroundColor: '#F5F9FF',
    borderRadius: 12,
    padding: 12,
  },
  cardRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  cardRowLabel: {
    marginLeft: 6,
    color: '#607D8B',
    fontWeight: '500',
    flex: 1,
  },
  cardRowValue: {
    color: '#263238',
    fontWeight: 'bold',
  },
  itemsSection: {
    marginBottom: 16,
    width: '100%',
  },
  itemsHeader: {
    fontSize: 13,
    fontWeight: '600',
    color: '#90A4AE',
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  itemsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    marginTop: 10,
  },
  itemChip: {
    backgroundColor: '#F1F8E9',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    marginRight: 8,
    marginBottom: 8,
  },
  itemChipText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#558B2F',
  },
  itemChipPrice: {
    fontSize: 11,
    color: '#689F38',
    marginTop: 2,
  },
  cardFooter: {
    marginTop: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  footerHint: {
    fontSize: 12,
    color: '#90A4AE',
  },
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.3)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalCardWrapper: {
    width: '90%',
    maxWidth: 420,
    maxHeight: '85%',
    alignSelf: 'center',
  },
  modalCardScrollable: {
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 20,
    width: '100%',
  },
  modalCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 24,
    width: '85%',
    elevation: 4,
    alignItems: 'center',
  },
  orderHeaderCompact: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 12,
  },
  modalTitleCompact: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#3578C9',
    marginBottom: 2,
  },
  modalDateCompact: {
    color: '#90A4AE',
    fontSize: 11,
  },
  statusBadgeCompact: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    marginLeft: 8,
  },
  statusTextCompact: {
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  modalTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#3578C9',
    textAlign: 'left',
    width: '100%',
    marginBottom: 4,
  },
  modalDate: {
    color: '#90A4AE',
    fontSize: 13,
    marginTop: 2,
    marginBottom: 12,
    textAlign: 'left',
    width: '100%',
  },
  modalSummaryCompact: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    width: '100%',
    marginBottom: 12,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderColor: '#E0E0E0',
  },
  modalSummaryLabelCompact: {
    color: '#90A4AE',
    fontSize: 11,
    marginBottom: 2,
  },
  modalSummaryValueCompact: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#263238',
  },
  modalSummary: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    marginTop: 16,
    marginBottom: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: '#E0E0E0',
  },
  modalSummaryLabel: {
    color: '#90A4AE',
    fontSize: 12,
  },
  modalSummaryValue: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#263238',
    marginTop: 4,
  },
  itemName: {
    fontWeight: '600',
    color: '#263238',
  },
  modalItemRowCompact: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
    paddingVertical: 2,
  },
  modalItemRow: {
    width: '100%',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
    paddingVertical: 6,
    paddingHorizontal: 0,
  },
  itemNameCompact: {
    fontSize: 12,
    color: '#546E7A',
    flex: 1,
  },
  modalItemPriceCompact: {
    fontSize: 12,
    fontWeight: '600',
    color: '#263238',
    marginLeft: 8,
  },
  modalItemDetail: {
    color: '#78909C',
    fontSize: 12,
  },
  modalItemPrice: {
    fontWeight: 'bold',
    color: '#263238',
    fontSize: 15,
  },
  modalActionsContainer: {
    width: '100%',
    marginTop: 24,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#E0E0E0',
  },
  closeBtn: {
    backgroundColor: '#ECEFF1',
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 32,
    alignSelf: 'center',
    minWidth: 120,
    alignItems: 'center',
  },
  closeBtnText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 16,
  },
  rateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: '#E3F2FD',
    gap: 4,
  },
  ratedButton: {
    backgroundColor: '#FFF3E0',
  },
  rateButtonText: {
    color: '#3578C9',
    fontWeight: '600',
    fontSize: 12,
  },
  ratedButtonText: {
    color: '#FFA000',
  },
  ratingModalCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 24,
    width: '90%',
    maxHeight: '90%',
    alignSelf: 'center',
    marginVertical: '5%',
  },
  ratingModalTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#3578C9',
    marginBottom: 4,
    textAlign: 'center',
  },
  ratingModalSubtitle: {
    fontSize: 14,
    color: '#90A4AE',
    marginBottom: 24,
    textAlign: 'center',
  },
  ratingModalButtons: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 24,
    gap: 12,
  },
  ratingModalButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  ratingCancelButton: {
    backgroundColor: '#ECEFF1',
  },
  ratingCancelButtonText: {
    color: '#607D8B',
    fontWeight: '600',
    fontSize: 16,
  },
  ratingSubmitButton: {
    backgroundColor: '#3FE0E8',
  },
  ratingSubmitButtonDisabled: {
    opacity: 0.6,
  },
  ratingSubmitButtonText: {
    color: '#fff',
    fontWeight: '600',
    fontSize: 16,
  },
  ratingSectionInModal: {
    marginTop: 20,
    paddingTop: 20,
    width: '100%',
    borderTopWidth: 1,
    borderTopColor: '#E0E0E0',
  },
  ratingSectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#3578C9',
    marginBottom: 20,
    textAlign: 'center',
  },
  ratingFieldContainer: {
    marginBottom: 18,
    width: '100%',
    alignItems: 'center',
    maxWidth: 400,
    alignSelf: 'center',
  },
  ratingLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#263238',
    marginBottom: 8,
    textAlign: 'center',
    width: '100%',
  },
  requiredStar: {
    color: '#E53935',
  },
  optionalText: {
    fontWeight: 'normal',
    color: '#90A4AE',
    fontSize: 13,
  },
  starsContainerCentered: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  starsContainer: {
    flexDirection: 'row',
    justifyContent: 'flex-start',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 4,
  },
  starButton: {
    padding: 4,
  },
  commentInputWrapper: {
    width: '100%',
    alignItems: 'center',
  },
  ratingCommentInput: {
    borderWidth: 1,
    borderColor: '#CFD8DC',
    borderRadius: 10,
    padding: 12,
    minHeight: 100,
    textAlignVertical: 'top',
    color: '#263238',
    fontSize: 14,
    backgroundColor: '#FAFAFA',
    width: '100%',
    textAlign: 'left',
  },
  characterCount: {
    fontSize: 12,
    color: '#90A4AE',
    textAlign: 'center',
    marginTop: 4,
    width: '100%',
  },
  photoContainerWrapper: {
    width: '100%',
    alignItems: 'center',
  },
  photoButton: {
    marginTop: 0,
    width: '100%',
    maxWidth: 300,
    alignSelf: 'center',
  },
  photoPlaceholder: {
    width: '100%',
    height: 140,
    backgroundColor: '#F5F5F5',
    borderRadius: 10,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: '#CFD8DC',
    borderStyle: 'dashed',
  },
  photoPlaceholderText: {
    color: '#3578C9',
    marginTop: 10,
    fontWeight: '500',
    fontSize: 14,
  },
  ratingPhotoPreview: {
    width: '100%',
    height: 140,
    borderRadius: 10,
    resizeMode: 'cover',
  },
  photoPreviewContainer: {
    position: 'relative',
    width: '100%',
  },
  removePhotoIconButton: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderRadius: 12,
    padding: 2,
  },
  removePhotoButton: {
    marginTop: 8,
    alignSelf: 'flex-start',
    padding: 4,
  },
  removePhotoText: {
    color: '#E53935',
    fontSize: 13,
    fontWeight: '500',
  },
  ratingActionsContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    marginTop: 20,
    width: '100%',
  },
  ratingCloseButton: {
    flex: 1,
    backgroundColor: '#ECEFF1',
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ratingCloseButtonText: {
    color: '#607D8B',
    fontWeight: '600',
    fontSize: 16,
  },
  ratingSubmitButtonInModal: {
    flex: 1,
    backgroundColor: '#3FE0E8',
    paddingVertical: 14,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#3FE0E8',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 3,
    elevation: 3,
  },
}); 
