import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, ActivityIndicator, Alert, RefreshControl } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import ProfileHeader from './components/ProfileHeader';
import { API_BASE_URL } from '../config/api';

export default function ScheduledOrdersScreen({ route, navigation }) {
  const { user } = route.params || {};
  const [scheduledOrders, setScheduledOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    if (user?.consumer_id) {
      fetchScheduledOrders();
    }
  }, [user]);

  const fetchScheduledOrders = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/get_scheduled_orders.php?consumer_id=${user.consumer_id}`);
      const data = await response.json();
      
      if (data.success) {
        setScheduledOrders(data.scheduled_orders || []);
      } else {
        Alert.alert('Error', data.error || 'Failed to fetch scheduled orders');
      }
    } catch (error) {
      console.error('Error fetching scheduled orders:', error);
      Alert.alert('Network Error', 'Unable to fetch scheduled orders. Please check your connection.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const handleRefresh = () => {
    setRefreshing(true);
    fetchScheduledOrders();
  };

  const handleCancelOrder = async (orderId) => {
    Alert.alert(
      'Cancel Scheduled Order',
      'Are you sure you want to cancel this scheduled order?',
      [
        { text: 'No', style: 'cancel' },
        {
          text: 'Yes, Cancel',
          style: 'destructive',
          onPress: async () => {
            try {
              const response = await fetch(`${API_BASE_URL}/get_scheduled_orders.php`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  action: 'cancel',
                  order_id: orderId,
                  consumer_id: user.consumer_id,
                }),
              });
              const data = await response.json();
              
              if (data.success) {
                Alert.alert('Success', 'Scheduled order cancelled successfully');
                fetchScheduledOrders();
              } else {
                Alert.alert('Error', data.error || 'Failed to cancel order');
              }
            } catch (error) {
              console.error('Error cancelling order:', error);
              Alert.alert('Network Error', 'Unable to cancel order. Please try again.');
            }
          },
        },
      ]
    );
  };

  const formatDate = (dateString) => {
    if (!dateString) return 'Not set';
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', { 
      weekday: 'short',
      year: 'numeric', 
      month: 'short', 
      day: 'numeric' 
    });
  };

  const formatTime = (timeString) => {
    if (!timeString) return 'Any time';
    const [hours, minutes] = timeString.split(':');
    const hour = parseInt(hours);
    const ampm = hour >= 12 ? 'PM' : 'AM';
    const displayHour = hour % 12 || 12;
    return `${displayHour}:${minutes} ${ampm}`;
  };

  const getRecurrenceLabel = (recurrenceType) => {
    switch (recurrenceType) {
      case 'weekly':
        return 'Weekly';
      case 'biweekly':
        return 'Bi-weekly';
      case 'monthly':
        return 'Monthly';
      default:
        return 'One-time';
    }
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ProfileHeader title="Scheduled Orders" navigation={navigation} />
        <ActivityIndicator size="large" color="#3FE0E8" style={{ marginTop: 40 }} />
        <Text style={styles.loadingText}>Loading scheduled orders...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <ProfileHeader title="Scheduled Orders" navigation={navigation} />

      <ScrollView
        style={styles.scrollView}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
        }
      >
        {scheduledOrders.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Ionicons name="calendar-outline" size={64} color="#ccc" />
            <Text style={styles.emptyText}>No scheduled orders</Text>
            <Text style={styles.emptySubtext}>
              Schedule your orders for future delivery or set up recurring orders
            </Text>
          </View>
        ) : (
          scheduledOrders.map((order) => (
            <View key={order.order_id} style={styles.orderCard}>
              <View style={styles.orderHeader}>
                <View style={styles.orderHeaderLeft}>
                  <Ionicons name="calendar" size={20} color="#3FE0E8" />
                  <Text style={styles.orderId}>Order #{order.order_id}</Text>
                </View>
                <View style={[styles.statusBadge, order.status === 'scheduled' && styles.statusBadgeScheduled]}>
                  <Text style={styles.statusText}>{order.status === 'scheduled' ? 'Scheduled' : order.status}</Text>
                </View>
              </View>

              <View style={styles.shopInfo}>
                <Ionicons name="storefront" size={16} color="#666" />
                <Text style={styles.shopName}>{order.shop_name || 'Shop'}</Text>
              </View>

              <View style={styles.scheduleInfo}>
                <View style={styles.scheduleRow}>
                  <Ionicons name="time-outline" size={16} color="#666" />
                  <Text style={styles.scheduleLabel}>Scheduled Date:</Text>
                  <Text style={styles.scheduleValue}>{formatDate(order.scheduled_date_formatted)}</Text>
                </View>
                <View style={styles.scheduleRow}>
                  <Ionicons name="time" size={16} color="#666" />
                  <Text style={styles.scheduleLabel}>Preferred Time:</Text>
                  <Text style={styles.scheduleValue}>{formatTime(order.scheduled_time_formatted)}</Text>
                </View>
                {order.recurrence_type && order.recurrence_type !== 'none' && (
                  <View style={styles.scheduleRow}>
                    <Ionicons name="repeat" size={16} color="#3FE0E8" />
                    <Text style={styles.scheduleLabel}>Repeat:</Text>
                    <Text style={[styles.scheduleValue, styles.recurrenceText]}>
                      {getRecurrenceLabel(order.recurrence_type)}
                    </Text>
                    {order.next_scheduled_date_formatted && (
                      <Text style={styles.nextDateText}>
                        (Next: {formatDate(order.next_scheduled_date_formatted)})
                      </Text>
                    )}
                  </View>
                )}
              </View>

              <View style={styles.itemsSection}>
                <Text style={styles.itemsTitle}>Items:</Text>
                {order.items && order.items.map((item, index) => (
                  <View key={index} style={styles.itemRow}>
                    <Text style={styles.itemName}>{item.container_name}</Text>
                    <Text style={styles.itemDetails}>
                      Qty: {item.quantity} × ₱{parseFloat(item.price).toFixed(2)}
                    </Text>
                  </View>
                ))}
              </View>

              <View style={styles.orderFooter}>
                <Text style={styles.totalAmount}>Total: ₱{parseFloat(order.total_amount || order.total_price).toFixed(2)}</Text>
                <TouchableOpacity
                  style={styles.cancelButton}
                  onPress={() => handleCancelOrder(order.order_id)}
                >
                  <Text style={styles.cancelButtonText}>Cancel Order</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f5f5f5',
  },
  loadingText: {
    marginTop: 10,
    color: '#666',
  },
  scrollView: {
    flex: 1,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 40,
    marginTop: 100,
  },
  emptyText: {
    fontSize: 18,
    fontWeight: '600',
    color: '#666',
    marginTop: 16,
  },
  emptySubtext: {
    fontSize: 14,
    color: '#999',
    textAlign: 'center',
    marginTop: 8,
  },
  orderCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    margin: 16,
    marginBottom: 8,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  orderHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  orderHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  orderId: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
    marginLeft: 8,
  },
  statusBadge: {
    backgroundColor: '#e0e0e0',
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusBadgeScheduled: {
    backgroundColor: '#3FE0E8',
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#fff',
  },
  shopInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  shopName: {
    fontSize: 14,
    color: '#666',
    marginLeft: 6,
  },
  scheduleInfo: {
    backgroundColor: '#f8f9fa',
    padding: 12,
    borderRadius: 8,
    marginBottom: 12,
  },
  scheduleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
    flexWrap: 'wrap',
  },
  scheduleLabel: {
    fontSize: 14,
    color: '#666',
    marginLeft: 6,
    marginRight: 6,
  },
  scheduleValue: {
    fontSize: 14,
    color: '#333',
    fontWeight: '500',
  },
  recurrenceText: {
    color: '#3FE0E8',
    fontWeight: '600',
  },
  nextDateText: {
    fontSize: 12,
    color: '#999',
    marginLeft: 6,
  },
  itemsSection: {
    marginBottom: 12,
  },
  itemsTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#333',
    marginBottom: 8,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  itemName: {
    fontSize: 14,
    color: '#666',
    flex: 1,
  },
  itemDetails: {
    fontSize: 14,
    color: '#666',
  },
  orderFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#e0e0e0',
  },
  totalAmount: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
  },
  cancelButton: {
    backgroundColor: '#ff4444',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 8,
  },
  cancelButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
});

