import React, { useState, useEffect, useCallback, useRef } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  ScrollView, 
  TextInput, 
  TouchableOpacity, 
  Alert, 
  ActivityIndicator,
  Platform,
  RefreshControl
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { API_BASE_URL } from '../config/api';
import { useFocusEffect } from '@react-navigation/native';

export default function TextScreen({ navigation, route }) {
  const distributor = route?.params?.distributor;
  const [phoneNumber, setPhoneNumber] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [receivedOrders, setReceivedOrders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const isActiveRef = useRef(true);
  const scrollViewRef = useRef(null);
  
  // Rapid-click protection
  const sendLockRef = useRef(false);
  const fetchLockRef = useRef(false);
  const lastSendTimeRef = useRef(0);

  useFocusEffect(
    useCallback(() => {
      isActiveRef.current = true;
      fetchReceivedOrders();
      return () => {
        isActiveRef.current = false;
      };
    }, [distributor])
  );

  const fetchReceivedOrders = useCallback(async () => {
    if (!distributor?.distributor_id || !isActiveRef.current || fetchLockRef.current) {
      if (!distributor?.distributor_id && isActiveRef.current) {
        setReceivedOrders([]);
      }
      return;
    }

    fetchLockRef.current = true;
    try {
      if (isActiveRef.current) {
        setLoading(true);
      }
      
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);
      
      const response = await fetch(`${API_BASE_URL}/get_sms_orders.php?distributor_id=${distributor.distributor_id}`, {
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      
      if (controller.signal.aborted || !isActiveRef.current) return;
      
      const data = await response.json();
      
      if (data.success && Array.isArray(data.orders) && isActiveRef.current) {
        // Sort orders by oldest first (created_at ASC) - first come, first serve
        const sortedOrders = [...data.orders].sort((a, b) => {
          const dateA = new Date(a.created_at || a.order_date || 0);
          const dateB = new Date(b.created_at || b.order_date || 0);
          // If dates are equal, sort by order_id ASC (oldest order_id first)
          if (dateA.getTime() === dateB.getTime()) {
            return (a.order_id || a.sms_order_id || 0) - (b.order_id || b.sms_order_id || 0);
          }
          return dateA.getTime() - dateB.getTime(); // Oldest first (first come, first serve)
        });
        setReceivedOrders(sortedOrders);
      } else if (isActiveRef.current) {
        setReceivedOrders([]);
      }
    } catch (error) {
      if (error.name === 'AbortError') return;
      console.error('Error fetching received orders:', error);
      if (isActiveRef.current) {
        Alert.alert('Error', 'Failed to fetch received orders');
      }
    } finally {
      if (isActiveRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
      fetchLockRef.current = false;
    }
  }, [distributor]);

  const handleSendSMS = async () => {
    if (!isActiveRef.current || sendLockRef.current || sending) return;
    
    const now = Date.now();
    if (now - lastSendTimeRef.current < 2000) return; // Debounce 2 seconds
    
    if (!phoneNumber.trim()) {
      Alert.alert('Error', 'Please enter a phone number');
      return;
    }

    if (!message.trim()) {
      Alert.alert('Error', 'Please enter a message');
      return;
    }

    // Validate phone number format (should start with +63)
    const phoneRegex = /^\+639\d{9}$/;
    if (!phoneRegex.test(phoneNumber.trim())) {
      Alert.alert('Error', 'Phone number must be in format: +639XXXXXXXXX');
      return;
    }

    sendLockRef.current = true;
    lastSendTimeRef.current = now;
    
    if (isActiveRef.current) {
      setSending(true);
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30000);
      
      const response = await fetch(`${API_BASE_URL}/send_sms_api.php`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          phone: phoneNumber.trim(),
          message: message.trim(),
          distributor_id: distributor?.distributor_id || null,
        }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      
      if (controller.signal.aborted || !isActiveRef.current) {
        sendLockRef.current = false;
        return;
      }

      const data = await response.json();
      
      if (data.success && isActiveRef.current) {
        Alert.alert('Success', 'SMS sent successfully!');
        setPhoneNumber('');
        setMessage('');
      } else if (isActiveRef.current) {
        Alert.alert('Error', data.message || 'Failed to send SMS');
      }
    } catch (error) {
      if (error.name === 'AbortError') {
        Alert.alert('Error', 'Request timeout. Please try again.');
      } else {
        console.error('Error sending SMS:', error);
        Alert.alert('Error', 'Failed to send SMS. Please try again.');
      }
    } finally {
      if (isActiveRef.current) {
        setSending(false);
      }
      sendLockRef.current = false;
    }
  };

  // Helper function to format phone number to +639XXXXXXXXX format
  const formatPhoneNumber = (phone) => {
    if (!phone) return '';
    
    // Remove all non-digit characters except +
    let cleaned = phone.replace(/[^\d+]/g, '');
    
    // If it starts with +63, return as is
    if (cleaned.startsWith('+63')) {
      return cleaned;
    }
    
    // If it starts with 63, add +
    if (cleaned.startsWith('63')) {
      return '+' + cleaned;
    }
    
    // If it starts with 0, replace with +63
    if (cleaned.startsWith('0')) {
      return '+63' + cleaned.substring(1);
    }
    
    // If it's 9 digits, add +63
    if (cleaned.length === 10 && cleaned.startsWith('9')) {
      return '+63' + cleaned;
    }
    
    // If it's already 11 digits starting with 9, add +63
    if (cleaned.length === 11 && cleaned.startsWith('9')) {
      return '+63' + cleaned;
    }
    
    // Default: try to add +63 if it looks like a valid number
    if (cleaned.length >= 10) {
      return '+63' + cleaned.replace(/^63?0?/, '');
    }
    
    return phone; // Return original if can't format
  };

  const handleReply = async (order) => {
    if (!isActiveRef.current || sendLockRef.current || sending) return;
    
    // Get contact number - prefer consumer contact_number, fallback to sender_phone_number or sender
    let contactNumber = order.contact_number || order.sender_phone_number || order.sender || '';
    
    if (!contactNumber) {
      Alert.alert('Error', 'No contact number found for this order');
      return;
    }
    
    // Format the phone number
    const formattedPhone = formatPhoneNumber(contactNumber);
    
    // Validate phone number format
    const phoneRegex = /^\+639\d{9}$/;
    if (!phoneRegex.test(formattedPhone)) {
      Alert.alert(
        'Invalid Phone Number', 
        `Cannot send reply. Phone number format is invalid: ${formattedPhone}\n\nExpected format: +639XXXXXXXXX`,
        [
          { text: 'Cancel', style: 'cancel' },
          { 
            text: 'Use Anyway', 
            onPress: () => {
              // Pre-fill phone number and let user edit message
              setPhoneNumber(formattedPhone);
              setMessage('');
              // Scroll to top would be handled by the ScrollView ref if we had one
            }
          }
        ]
      );
      return;
    }
    
    // Show prompt for quick reply or custom message
    Alert.alert(
      'Reply to Order', 
      `Send reply to ${formattedPhone}?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { 
          text: 'Quick Reply', 
          onPress: async () => {
            // Send a default quick reply message
            const defaultMessage = `Thank you for your order! We have received your request and will process it shortly. Order ID: ${order.order_id || order.sms_order_id}`;
            await sendReplySMS(formattedPhone, defaultMessage);
          }
        },
        { 
          text: 'Custom Message', 
          onPress: () => {
            // Pre-fill phone number and let user type custom message
            setPhoneNumber(formattedPhone);
            setMessage('');
            // Scroll to top to show the input section
            setTimeout(() => {
              if (scrollViewRef.current) {
                scrollViewRef.current.scrollTo({ y: 0, animated: true });
              }
            }, 100);
          }
        }
      ]
    );
  };

  // Helper function to send reply SMS
  const sendReplySMS = async (phone, replyMessage) => {
    if (!isActiveRef.current || sendLockRef.current || sending) return;
    
    const now = Date.now();
    if (now - lastSendTimeRef.current < 2000) return; // Debounce 2 seconds
    
    if (!phone.trim()) {
      Alert.alert('Error', 'Phone number is required');
      return;
    }

    if (!replyMessage.trim()) {
      Alert.alert('Error', 'Message is required');
      return;
    }

    // Validate phone number format
    const phoneRegex = /^\+639\d{9}$/;
    if (!phoneRegex.test(phone.trim())) {
      Alert.alert('Error', 'Phone number must be in format: +639XXXXXXXXX');
      return;
    }

    sendLockRef.current = true;
    lastSendTimeRef.current = now;
    
    if (isActiveRef.current) {
      setSending(true);
    }

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 30000);
      
      const response = await fetch(`${API_BASE_URL}/send_sms_api.php`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          phone: phone.trim(),
          message: replyMessage.trim(),
          distributor_id: distributor?.distributor_id || null,
        }),
        signal: controller.signal
      });
      clearTimeout(timeoutId);
      
      if (controller.signal.aborted || !isActiveRef.current) {
        sendLockRef.current = false;
        return;
      }

      const data = await response.json();
      
      if (data.success && isActiveRef.current) {
        Alert.alert('Success', 'Reply sent successfully!');
        // Refresh orders to see updated status
        fetchReceivedOrders();
      } else if (isActiveRef.current) {
        Alert.alert('Error', data.message || 'Failed to send reply');
      }
    } catch (error) {
      if (error.name === 'AbortError') {
        if (isActiveRef.current) {
          Alert.alert('Error', 'Request timeout. Please try again.');
        }
      } else {
        console.error('Error sending reply SMS:', error);
        if (isActiveRef.current) {
          Alert.alert('Error', 'Failed to send reply. Please try again.');
        }
      }
    } finally {
      if (isActiveRef.current) {
        setSending(false);
      }
      sendLockRef.current = false;
    }
  };

  const handleRefresh = () => {
    setRefreshing(true);
    fetchReceivedOrders();
  };

  const formatDate = (dateString) => {
    if (!dateString) return '-';
    try {
      const date = new Date(dateString);
      return date.toLocaleString('en-US', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    } catch (e) {
      return dateString;
    }
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <LinearGradient colors={['#3FE0E8', '#3578C9']} style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Orders by Text</Text>
        <View style={styles.headerRight} />
      </LinearGradient>

      <ScrollView 
        ref={scrollViewRef}
        style={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor="#3578C9"
          />
        }
      >
        {/* Send SMS to Any Number Section */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Send SMS to Any Number</Text>
          <Text style={styles.formatHint}>Format: +639XXXXXXXXX</Text>
          
          <View style={styles.inputRow}>
            <TextInput
              style={styles.phoneInput}
              placeholder="e.g. +639123456789"
              placeholderTextColor="#999"
              value={phoneNumber}
              onChangeText={setPhoneNumber}
              keyboardType="phone-pad"
              autoCapitalize="none"
            />
            <TextInput
              style={styles.messageInput}
              placeholder="Enter message"
              placeholderTextColor="#999"
              value={message}
              onChangeText={setMessage}
              multiline
            />
            <TouchableOpacity
              style={[styles.sendButton, sending && styles.sendButtonDisabled]}
              onPress={handleSendSMS}
              disabled={sending}
            >
              {sending ? (
                <ActivityIndicator size="small" color="#fff" />
              ) : (
                <Text style={styles.sendButtonText}>Send SMS</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>

        {/* Received Orders Section */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Received Orders</Text>
          
          {loading && receivedOrders.length === 0 ? (
            <View style={styles.loadingContainer}>
              <ActivityIndicator size="large" color="#3578C9" />
              <Text style={styles.loadingText}>Loading orders...</Text>
            </View>
          ) : receivedOrders.length === 0 ? (
            <View style={styles.emptyContainer}>
              <Ionicons name="mail-outline" size={48} color="#ccc" />
              <Text style={styles.emptyText}>No received orders yet</Text>
            </View>
          ) : (
            <ScrollView horizontal showsHorizontalScrollIndicator={false}>
              <View style={styles.tableContainer}>
                {/* Table Header */}
                <View style={styles.tableHeader}>
                  <Text style={[styles.tableHeaderText, styles.colOrderId]}>ORDER ID</Text>
                  <Text style={[styles.tableHeaderText, styles.colSender]}>SENDER</Text>
                  <Text style={[styles.tableHeaderText, styles.colMessage]}>MESSAGE</Text>
                  <Text style={[styles.tableHeaderText, styles.colStatus]}>STATUS</Text>
                  <Text style={[styles.tableHeaderText, styles.colCreatedAt]}>CREATED AT</Text>
                  <Text style={[styles.tableHeaderText, styles.colUpdatedAt]}>UPDATED AT</Text>
                  <Text style={[styles.tableHeaderText, styles.colAction]}>ACTION</Text>
                </View>

                {/* Table Rows */}
                {receivedOrders.map((order) => (
                  <View key={order.order_id || order.sms_order_id} style={styles.tableRow}>
                    <Text style={[styles.tableCell, styles.colOrderId]}>{order.order_id || order.sms_order_id}</Text>
                    <Text style={[styles.tableCell, styles.colSender, styles.boldText]}>
                      {order.sender || order.sender_phone_number || '-'}
                    </Text>
                    <Text style={[styles.tableCell, styles.colMessage]} numberOfLines={2}>
                      {order.message || '-'}
                    </Text>
                    <Text style={[styles.tableCell, styles.colStatus]}>
                      {order.status || '-'}
                    </Text>
                    <Text style={[styles.tableCell, styles.colCreatedAt]}>
                      {formatDate(order.created_at)}
                    </Text>
                    <Text style={[styles.tableCell, styles.colUpdatedAt]}>
                      {formatDate(order.updated_at)}
                    </Text>
                    <View style={[styles.tableCell, styles.colAction]}>
                      <TouchableOpacity
                        style={styles.replyButton}
                        onPress={() => handleReply(order)}
                      >
                        <Text style={styles.replyButtonText}>Reply</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </View>
            </ScrollView>
          )}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f4f7fb',
  },
  header: {
    paddingTop: Platform.OS === 'ios' ? 54 : 32,
    paddingBottom: 18,
    paddingHorizontal: 16,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backButton: {
    padding: 8,
  },
  headerTitle: {
    fontSize: 19,
    fontWeight: 'bold',
    color: '#fff',
    letterSpacing: 0.2,
    flex: 1,
    textAlign: 'center',
    marginHorizontal: 16,
  },
  headerRight: {
    width: 40,
  },
  content: {
    flex: 1,
    padding: 18,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
    elevation: 3,
    shadowColor: '#3578C9',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 6,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#222',
    marginBottom: 8,
  },
  formatHint: {
    fontSize: 14,
    color: '#888',
    marginBottom: 16,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  phoneInput: {
    flex: 2,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    padding: 12,
    fontSize: 14,
    color: '#222',
    backgroundColor: '#f9f9f9',
    minHeight: 50,
  },
  messageInput: {
    flex: 3,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    padding: 12,
    fontSize: 14,
    color: '#222',
    backgroundColor: '#f9f9f9',
    minHeight: 50,
    maxHeight: 100,
  },
  sendButton: {
    backgroundColor: '#4CAF50',
    borderRadius: 8,
    paddingHorizontal: 20,
    paddingVertical: 12,
    justifyContent: 'center',
    alignItems: 'center',
    minHeight: 50,
    minWidth: 100,
  },
  sendButtonDisabled: {
    backgroundColor: '#a0a0a0',
  },
  sendButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  loadingContainer: {
    padding: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    marginTop: 12,
    fontSize: 14,
    color: '#888',
  },
  emptyContainer: {
    padding: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    marginTop: 12,
    fontSize: 14,
    color: '#888',
  },
  tableContainer: {
    minWidth: '100%',
  },
  tableHeader: {
    flexDirection: 'row',
    backgroundColor: '#e0eaf0',
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderBottomWidth: 2,
    borderBottomColor: '#3578C9',
  },
  tableHeaderText: {
    fontSize: 13,
    fontWeight: 'bold',
    color: '#3578C9',
    textAlign: 'center',
  },
  tableRow: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
    paddingVertical: 12,
    paddingHorizontal: 8,
    backgroundColor: '#fff',
  },
  tableCell: {
    fontSize: 13,
    color: '#222',
    paddingHorizontal: 4,
    textAlign: 'left',
  },
  boldText: {
    fontWeight: 'bold',
  },
  colOrderId: {
    width: 80,
  },
  colSender: {
    width: 130,
  },
  colMessage: {
    width: 180,
  },
  colStatus: {
    width: 100,
  },
  colCreatedAt: {
    width: 150,
  },
  colUpdatedAt: {
    width: 150,
  },
  colAction: {
    width: 80,
    alignItems: 'center',
    justifyContent: 'center',
  },
  replyButton: {
    backgroundColor: '#3578C9',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
  },
  replyButtonText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
});

