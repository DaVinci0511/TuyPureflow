import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, RefreshControl, Alert, AppState, Modal, ScrollView, ActivityIndicator } from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import ProfileHeader from './components/ProfileHeader';
import { API_BASE_URL } from '../config/api';

export default function NotificationScreen({ route, navigation }) {
  const user = route?.params?.user;
  const [notifications, setNotifications] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const refreshIntervalRef = useRef(null);
  const [modalVisible, setModalVisible] = useState(false);
  const [orderDetails, setOrderDetails] = useState(null);
  const [loadingOrder, setLoadingOrder] = useState(false);

  const fetchNotifications = useCallback(
    async (showLoader = true) => {
      if (!user?.consumer_id) {
        setNotifications([]);
        setLoading(false);
        setRefreshing(false);
        return;
      }

      if (showLoader) setLoading(true);
      try {
        const response = await fetch(`${API_BASE_URL}/get_notifications.php?consumer_id=${user.consumer_id}`);
        const text = await response.text();
        const data = text ? JSON.parse(text) : { success: false, error: 'Empty response' };
        
        if (data.success) {
          const notificationList = Array.isArray(data.notifications) ? data.notifications : [];
          setNotifications(notificationList);
          console.log(`[NotificationScreen] Fetched ${notificationList.length} notifications for consumer_id: ${user.consumer_id}`);
          
          // Log first notification if exists for debugging
          if (notificationList.length > 0) {
            console.log(`[NotificationScreen] Latest notification:`, notificationList[0]);
          }
        } else {
          console.error('[NotificationScreen] Failed to fetch notifications:', data.error);
          Alert.alert('Error', data.error || 'Failed to fetch notifications');
        }
      } catch (error) {
        console.error('[NotificationScreen] Fetch error:', error);
        Alert.alert('Network Error', 'Failed to fetch notifications');
      } finally {
        if (showLoader) setLoading(false);
        setRefreshing(false);
      }
    },
    [user?.consumer_id]
  );

  useEffect(() => {
    fetchNotifications(true);
  }, [fetchNotifications]);

  useFocusEffect(
    useCallback(() => {
      fetchNotifications(false);
      
      // Start polling for new notifications every 10 seconds when screen is focused
      refreshIntervalRef.current = setInterval(() => {
        fetchNotifications(false);
      }, 10000); // Check every 10 seconds
      
      return () => {
        // Cleanup interval when screen loses focus
        if (refreshIntervalRef.current) {
          clearInterval(refreshIntervalRef.current);
          refreshIntervalRef.current = null;
        }
      };
    }, [fetchNotifications])
  );

  // Refresh when app comes to foreground
  useEffect(() => {
    const handleAppStateChange = (nextAppState) => {
      if (nextAppState === 'active' && user?.consumer_id) {
        fetchNotifications(false);
      }
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => subscription?.remove();
  }, [user?.consumer_id, fetchNotifications]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchNotifications(false);
  };

  // Extract order_id from notification message
  const extractOrderId = (message) => {
    if (!message) return null;
    // Match patterns like "order #123" or "Order #123"
    const match = message.match(/order\s*#(\d+)/i);
    return match ? parseInt(match[1]) : null;
  };

  // Fetch order details
  const fetchOrderDetails = async (orderId) => {
    if (!orderId || !user?.consumer_id) {
      Alert.alert('Error', 'Unable to fetch order details');
      return;
    }

    setLoadingOrder(true);
    try {
      const response = await fetch(`${API_BASE_URL}/get_order_details.php?consumer_id=${user.consumer_id}&order_id=${orderId}`);
      const text = await response.text();
      const data = text ? JSON.parse(text) : { success: false };
      
      if (data.success && data.order) {
        setOrderDetails(data.order);
        setModalVisible(true);
      } else {
        Alert.alert('Error', data.message || 'Failed to fetch order details');
      }
    } catch (error) {
      console.error('Error fetching order details:', error);
      Alert.alert('Error', 'Network error. Please try again.');
    } finally {
      setLoadingOrder(false);
    }
  };

  const markAsRead = async (notificationId) => {
    try {
      const response = await fetch(`${API_BASE_URL}/get_notifications.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          notification_id: notificationId,
          consumer_id: user.consumer_id
        }),
      });
      
      const data = await response.json();
      if (data.success) {
        // Update local state to mark as read
        setNotifications(prev => 
          prev.map(notif => 
            notif.notification_id === notificationId 
              ? { ...notif, status: 'Read' }
              : notif
          )
        );
      }
    } catch (error) {
      console.log('Error marking notification as read:', error);
    }
  };

  // Handle notification click
  const handleNotificationPress = async (notification) => {
    // Mark as read
    await markAsRead(notification.notification_id);
    
    // Extract order_id from message
    const orderId = extractOrderId(notification.message);
    
    if (orderId) {
      // Fetch and show order details
      await fetchOrderDetails(orderId);
    } else {
      // If no order_id found, just show the notification message
      Alert.alert('Notification', notification.message);
    }
  };

  const getStatusColor = (status) => {
    switch (status?.toLowerCase()) {
      case 'pending': return '#FFA500';
      case 'processing': return '#007AFF';
      case 'out for delivery': return '#FF6B35';
      case 'completed': return '#4CAF50';
      case 'cancelled': return '#FF3B30';
      default: return '#666';
    }
  };

  const formatTimestamp = (timestamp) => {
    if (!timestamp) return 'N/A';
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) return timestamp;
    return date.toLocaleString('en-PH', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
    });
  };

  const renderNotification = ({ item }) => (
    <TouchableOpacity 
      style={[styles.notificationCard, item.status === 'Unread' && styles.unreadCard]}
      onPress={() => handleNotificationPress(item)}
    >
      <View style={styles.notificationHeader}>
        <Text style={styles.notificationTitle}>Order Update</Text>
        {item.status === 'Unread' && <View style={styles.unreadDot} />}
      </View>
      
      <Text style={styles.notificationMessage}>{item.message}</Text>
      
      <Text style={styles.timestamp}>
        {formatTimestamp(item.created_at)}
      </Text>
    </TouchableOpacity>
  );

  if (!user?.consumer_id) {
    return (
      <View style={styles.container}>
        <ProfileHeader title="Notifications" navigation={navigation} />
        <View style={styles.emptyContainer}>
          <Ionicons name="log-in-outline" size={64} color="#ccc" />
          <Text style={styles.emptyText}>Sign in to view notifications</Text>
          <Text style={styles.emptySubtext}>Your order updates will appear here</Text>
        </View>
      </View>
    );
  }

  if (loading) {
    return (
      <View style={styles.container}>
        <ProfileHeader title="Notifications" navigation={navigation} />
        <Text style={styles.loadingText}>Loading notifications...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ProfileHeader title="Notifications" navigation={navigation} />

      <FlatList
        data={notifications}
        keyExtractor={item => String(item.notification_id)}
        renderItem={renderNotification}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        ListEmptyComponent={
          <View style={styles.emptyContainer}>
            <Ionicons name="notifications-off" size={64} color="#ccc" />
            <Text style={styles.emptyText}>No notifications yet</Text>
            <Text style={styles.emptySubtext}>You'll see order updates here</Text>
          </View>
        }
        contentContainerStyle={styles.listContainer}
      />

      {/* Order Details Modal */}
      <Modal
        visible={modalVisible}
        transparent={true}
        animationType="slide"
        onRequestClose={() => setModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Order Details</Text>
              <TouchableOpacity onPress={() => setModalVisible(false)}>
                <Ionicons name="close" size={24} color="#333" />
              </TouchableOpacity>
            </View>

            {loadingOrder ? (
              <View style={styles.loadingContainer}>
                <ActivityIndicator size="large" color="#3FE0E8" />
                <Text style={styles.loadingText}>Loading order details...</Text>
              </View>
            ) : orderDetails ? (
              <ScrollView style={styles.modalBody} showsVerticalScrollIndicator={false}>
                <View style={styles.orderInfoSection}>
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Order ID:</Text>
                    <Text style={styles.infoValue}>#{orderDetails.order_id}</Text>
                  </View>
                  
                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Status:</Text>
                    <View style={[styles.statusBadge, { backgroundColor: getStatusColor(orderDetails.status) }]}>
                      <Text style={styles.statusBadgeText}>{orderDetails.status}</Text>
                    </View>
                  </View>

                  {orderDetails.delivery_number && (
                    <View style={styles.infoRow}>
                      <Text style={styles.infoLabel}>Delivery:</Text>
                      <Text style={styles.infoValue}>
                        {orderDetails.delivery_number === 1 ? '1st' : 
                         orderDetails.delivery_number === 2 ? '2nd' :
                         orderDetails.delivery_number === 3 ? '3rd' :
                         `${orderDetails.delivery_number}th`} Delivery
                      </Text>
                    </View>
                  )}

                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Shop:</Text>
                    <Text style={styles.infoValue}>{orderDetails.business_name || 'N/A'}</Text>
                  </View>

                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Total Amount:</Text>
                    <Text style={[styles.infoValue, styles.priceText]}>₱{Number(orderDetails.total_amount || 0).toFixed(2)}</Text>
                  </View>

                  <View style={styles.infoRow}>
                    <Text style={styles.infoLabel}>Quantity:</Text>
                    <Text style={styles.infoValue}>
                      {orderDetails.quantity !== null && orderDetails.quantity !== undefined 
                        ? orderDetails.quantity 
                        : 'N/A'}
                    </Text>
                  </View>

                  {orderDetails.order_date && (
                    <View style={styles.infoRow}>
                      <Text style={styles.infoLabel}>Order Date:</Text>
                      <Text style={styles.infoValue}>
                        {new Date(orderDetails.order_date).toLocaleString('en-PH', {
                          month: 'short',
                          day: 'numeric',
                          year: 'numeric',
                          hour: 'numeric',
                          minute: '2-digit',
                        })}
                      </Text>
                    </View>
                  )}

                  {orderDetails.delivery_address && orderDetails.delivery_address !== 'No address on file' && (
                    <View style={styles.infoRow}>
                      <Text style={styles.infoLabel}>Delivery Address:</Text>
                      <Text style={styles.infoValue}>{orderDetails.delivery_address}</Text>
                    </View>
                  )}

                  {orderDetails.rider && (
                    <View style={styles.riderSection}>
                      <Text style={styles.sectionTitle}>Delivery Rider</Text>
                      <View style={styles.infoRow}>
                        <Text style={styles.infoLabel}>Name:</Text>
                        <Text style={styles.infoValue}>{orderDetails.rider.rider_name || 'N/A'}</Text>
                      </View>
                      {orderDetails.rider.rider_phone && (
                        <View style={styles.infoRow}>
                          <Text style={styles.infoLabel}>Phone:</Text>
                          <Text style={styles.infoValue}>{orderDetails.rider.rider_phone}</Text>
                        </View>
                      )}
                    </View>
                  )}
                </View>
              </ScrollView>
            ) : (
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyText}>No order details available</Text>
              </View>
            )}

            <View style={styles.modalFooter}>
              <TouchableOpacity 
                style={styles.closeButton}
                onPress={() => setModalVisible(false)}
              >
                <Text style={styles.closeButtonText}>Close</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f7fafd',
  },
  listContainer: {
    padding: 16,
  },
  notificationCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  unreadCard: {
    borderLeftWidth: 4,
    borderLeftColor: '#3578C9',
  },
  notificationHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  notificationTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
    flex: 1,
  },
  unreadDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#3578C9',
  },
  notificationMessage: {
    fontSize: 14,
    color: '#666',
    marginBottom: 8,
    lineHeight: 20,
  },
  statusContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  statusLabel: {
    fontSize: 14,
    color: '#666',
  },
  statusText: {
    fontSize: 14,
    fontWeight: 'bold',
  },
  timestamp: {
    fontSize: 12,
    color: '#999',
    textAlign: 'right',
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
  },
  emptyText: {
    fontSize: 18,
    color: '#666',
    marginTop: 16,
    fontWeight: '500',
  },
  emptySubtext: {
    fontSize: 14,
    color: '#999',
    marginTop: 8,
  },
  loadingText: {
    textAlign: 'center',
    marginTop: 50,
    fontSize: 16,
    color: '#666',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '90%',
    paddingBottom: 20,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#333',
  },
  modalBody: {
    padding: 20,
  },
  loadingContainer: {
    padding: 40,
    alignItems: 'center',
  },
  orderInfoSection: {
    marginBottom: 20,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  infoLabel: {
    fontSize: 14,
    color: '#666',
    fontWeight: '500',
    flex: 1,
  },
  infoValue: {
    fontSize: 14,
    color: '#333',
    fontWeight: '600',
    flex: 1,
    textAlign: 'right',
  },
  priceText: {
    color: '#3FE0E8',
    fontSize: 16,
  },
  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  statusBadgeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  riderSection: {
    marginTop: 20,
    paddingTop: 20,
    borderTopWidth: 2,
    borderTopColor: '#eee',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 12,
  },
  modalFooter: {
    paddingHorizontal: 20,
    paddingTop: 10,
  },
  closeButton: {
    backgroundColor: '#3FE0E8',
    borderRadius: 25,
    paddingVertical: 12,
    alignItems: 'center',
  },
  closeButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
}); 