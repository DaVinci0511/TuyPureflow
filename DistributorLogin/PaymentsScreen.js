import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, FlatList, ActivityIndicator, RefreshControl, Modal, TextInput, Alert, KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import DateTimePicker from '@react-native-community/datetimepicker';
import { API_BASE_URL } from '../config/api';

const FILTERS = ['Paid', 'Unpaid', 'Outstanding'];

export default function PaymentsScreen({ navigation, route }) {
  const distributor = route?.params?.distributor;
  const [records, setRecords] = useState([]);
  const [filter, setFilter] = useState('Paid');
  const [stats, setStats] = useState(null);
  const [consumersWithOutstanding, setConsumersWithOutstanding] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [selectedRecord, setSelectedRecord] = useState(null);
  const [editStatus, setEditStatus] = useState('paid');
  const [editAmount, setEditAmount] = useState('');
  const [editReason, setEditReason] = useState('');
  const [editLoading, setEditLoading] = useState(false);
  const [selectedConsumerId, setSelectedConsumerId] = useState(null);
  const [consumerDropdownVisible, setConsumerDropdownVisible] = useState(false);
  const [startDate, setStartDate] = useState(null);
  const [endDate, setEndDate] = useState(null);
  const [showStartDatePicker, setShowStartDatePicker] = useState(false);
  const [showEndDatePicker, setShowEndDatePicker] = useState(false);

  const formatCurrency = (value) => {
    const num = Number(value) || 0;
    return `₱${num.toLocaleString('en-PH', { minimumFractionDigits: 2 })}`;
  };

  const fetchPayments = async () => {
    if (!distributor?.distributor_id) {
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      const response = await fetch(`${API_BASE_URL}/get_payment_status.php?distributor_id=${distributor.distributor_id}`);
      const data = await response.json();
      if (data.success) {
        setRecords(data.records || []);
        setStats(data.stats || null);
        setConsumersWithOutstanding(data.consumers_with_outstanding || []);
      }
    } catch (error) {
      console.log('Payments fetch error:', error);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useEffect(() => {
    fetchPayments();
  }, [distributor?.distributor_id]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    fetchPayments();
  }, [distributor?.distributor_id]);

  const handleBack = () => navigation.goBack();

  const openEditModal = (record) => {
    let status = record.payment_status === 'paid' ? 'paid' : 
                 record.payment_status === 'outstanding' ? 'outstanding' : 'unpaid';
    setSelectedRecord(record);
    setEditStatus(status);
    const defaultAmount = record.amount_due ?? record.payment_amount ?? record.total_amount ?? record.total_price ?? 0;
    // For outstanding, show the partial payment amount (payment_amount - outstanding_balance)
    if (status === 'outstanding' && record.outstanding_balance !== undefined) {
      const partialPaid = defaultAmount - (parseFloat(record.outstanding_balance) || 0);
      setEditAmount(partialPaid > 0 ? String(partialPaid) : '');
    } else {
      setEditAmount(status === 'paid' ? String(defaultAmount || '') : '');
    }
    setEditReason(record.unpaid_reason || '');
    setEditModalVisible(true);
  };

  const closeEditModal = () => {
    setEditModalVisible(false);
    setSelectedRecord(null);
    setEditReason('');
    setEditAmount('');
    setEditLoading(false);
  };

  const submitPaymentUpdate = async () => {
    if (!selectedRecord || !distributor?.distributor_id) return;

    if (editStatus === 'paid') {
      const amountValue = parseFloat(editAmount);
      if (isNaN(amountValue) || amountValue <= 0) {
        Alert.alert('Invalid amount', 'Please enter the amount received.');
        return;
      }
    } else if (editStatus === 'outstanding') {
      const amountValue = parseFloat(editAmount);
      if (isNaN(amountValue) || amountValue <= 0) {
        Alert.alert('Invalid amount', 'Please enter the partial payment amount received.');
        return;
      }
      const totalAmount = selectedRecord.amount_due ?? selectedRecord.payment_amount ?? selectedRecord.total_amount ?? selectedRecord.total_price ?? 0;
      if (amountValue >= totalAmount) {
        Alert.alert('Invalid amount', 'Partial payment must be less than the total amount. Use "Paid" status for full payment.');
        return;
      }
    } else if (!editReason.trim()) {
      Alert.alert('Missing reason', 'Please provide a reason for the unpaid status.');
      return;
    }

    try {
      setEditLoading(true);
      const response = await fetch(`${API_BASE_URL}/update_payment_status.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          distributor_id: distributor.distributor_id,
          delivery_id: selectedRecord.delivery_id,
          payment_status: editStatus,
          payment_amount: editStatus === 'paid' ? parseFloat(editAmount) : null,
          partial_payment: editStatus === 'outstanding' ? parseFloat(editAmount) : null,
          unpaid_reason: editStatus === 'unpaid' ? editReason.trim() : null,
        }),
      });
      const data = await response.json();
      if (!data.success) {
        throw new Error(data.message || 'Unable to update payment');
      }
      Alert.alert('Success', data.message || 'Payment updated successfully.');
      closeEditModal();
      fetchPayments();
    } catch (error) {
      Alert.alert('Update failed', error.message || 'Please try again.');
      setEditLoading(false);
    }
  };

  // Helper function to check if a date is within the selected date range
  const isDateInRange = (dateString, start, end) => {
    if (!start && !end) return true; // No date filter applied
    if (!dateString) return false;
    
    const recordDate = new Date(dateString);
    recordDate.setHours(0, 0, 0, 0);
    
    if (start) {
      const startDateObj = new Date(start);
      startDateObj.setHours(0, 0, 0, 0);
      if (recordDate < startDateObj) return false;
    }
    
    if (end) {
      const endDateObj = new Date(end);
      endDateObj.setHours(23, 59, 59, 999);
      if (recordDate > endDateObj) return false;
    }
    
    return true;
  };

  // Get all unique consumers from records based on current filter
  const getConsumersByFilter = (records, currentFilter) => {
    const consumerMap = {};
    
    records.forEach(record => {
      let shouldInclude = false;
      
      if (currentFilter === 'Outstanding') {
        shouldInclude = record.outstanding_balance !== null && 
                       record.outstanding_balance !== undefined && 
                       parseFloat(record.outstanding_balance) > 0;
      } else {
        shouldInclude = record.payment_status === currentFilter.toLowerCase();
      }
      
      // Apply date filter for Paid and Unpaid
      if (shouldInclude && (currentFilter === 'Paid' || currentFilter === 'Unpaid')) {
        shouldInclude = isDateInRange(record.delivery_date, startDate, endDate);
      }
      
      if (shouldInclude) {
        const consumerId = record.consumer_id;
        
        if (!consumerMap[consumerId]) {
          consumerMap[consumerId] = {
            consumer_id: consumerId,
            consumer_name: record.consumer_name || 'Customer',
            consumer_phone: record.consumer_phone || '',
            order_count: 0
          };
        }
        
        consumerMap[consumerId].order_count += 1;
      }
    });
    
    return Object.values(consumerMap).sort((a, b) => 
      a.consumer_name.localeCompare(b.consumer_name)
    );
  };

  // Group outstanding balances by consumer (for Outstanding filter grouped view)
  const groupOutstandingByConsumer = (records) => {
    const consumerMap = {};
    
    records.forEach(record => {
      if (record.outstanding_balance !== null && 
          record.outstanding_balance !== undefined && 
          parseFloat(record.outstanding_balance) > 0) {
        const consumerId = record.consumer_id;
        
        if (!consumerMap[consumerId]) {
          consumerMap[consumerId] = {
            consumer_id: consumerId,
            consumer_name: record.consumer_name || 'Customer',
            consumer_phone: record.consumer_phone || '',
            total_outstanding: 0,
            order_count: 0,
            orders: []
          };
        }
        
        const outstanding = parseFloat(record.outstanding_balance) || 0;
        consumerMap[consumerId].total_outstanding += outstanding;
        consumerMap[consumerId].order_count += 1;
        consumerMap[consumerId].orders.push(record);
      }
    });
    
    return Object.values(consumerMap).sort((a, b) => b.total_outstanding - a.total_outstanding);
  };

  const filteredRecords = records.filter(record => {
    let matches = false;
    
    if (filter === 'Outstanding') {
      matches = record.outstanding_balance !== null && 
                record.outstanding_balance !== undefined && 
                parseFloat(record.outstanding_balance) > 0;
    } else {
      matches = record.payment_status === filter.toLowerCase();
    }
    
    // Apply date filter for Paid and Unpaid
    if (matches && (filter === 'Paid' || filter === 'Unpaid')) {
      matches = isDateInRange(record.delivery_date, startDate, endDate);
    }
    
    return matches;
  });

  // Get list of consumers based on current filter
  const availableConsumers = getConsumersByFilter(records, filter);
  // Use backend data if available, otherwise compute from records
  const computedConsumersWithOutstanding = groupOutstandingByConsumer(records);
  const finalConsumersWithOutstanding = consumersWithOutstanding.length > 0 
    ? consumersWithOutstanding 
    : computedConsumersWithOutstanding;

  // Get display records based on filter and selected consumer
  const getDisplayRecords = () => {
    // If a consumer is selected, show their records filtered by current filter
    if (selectedConsumerId) {
      let consumerRecords = records.filter(record => record.consumer_id === selectedConsumerId);
      
      // Apply filter to consumer's records
      if (filter === 'Outstanding') {
        return consumerRecords.filter(record => 
          record.outstanding_balance !== null && 
          record.outstanding_balance !== undefined && 
          parseFloat(record.outstanding_balance) > 0
        );
      } else {
        let filtered = consumerRecords.filter(record => 
          record.payment_status === filter.toLowerCase()
        );
        // Apply date filter for Paid and Unpaid
        if (filter === 'Paid' || filter === 'Unpaid') {
          filtered = filtered.filter(record => 
            isDateInRange(record.delivery_date, startDate, endDate)
          );
        }
        return filtered;
      }
    }
    
    // No consumer selected - show based on filter
    if (filter === 'Outstanding') {
      // Show grouped consumers
      return finalConsumersWithOutstanding;
    }
    
    return filteredRecords;
  };

  const displayRecords = getDisplayRecords();

  // Calculate filtered stats based on date filter
  const calculateFilteredStats = () => {
    // Always apply date filter if dates are selected (for Paid/Unpaid filters)
    let filteredRecordsForStats = records;
    
    if ((filter === 'Paid' || filter === 'Unpaid') && (startDate || endDate)) {
      filteredRecordsForStats = records.filter(record => 
        isDateInRange(record.delivery_date, startDate, endDate)
      );
    }

    const filteredStats = {
      paid_count: 0,
      unpaid_count: 0,
      paid_total: 0,
      unpaid_total: 0,
      grand_total: 0,
    };

    filteredRecordsForStats.forEach(record => {
      const status = record.payment_status?.toLowerCase() || '';
      const amount = parseFloat(record.amount_due || record.payment_amount || record.total_amount || 0);

      if (status === 'paid') {
        filteredStats.paid_count += 1;
        filteredStats.paid_total += amount;
        filteredStats.grand_total += amount; // Total is sum of paid amounts
      } else if (status === 'unpaid') {
        filteredStats.unpaid_count += 1;
        filteredStats.unpaid_total += amount;
      }
      // Note: outstanding records are not included in these stats
    });

    return filteredStats;
  };

  // Use filtered stats when date filter is applied, otherwise use original stats
  const filteredStats = calculateFilteredStats();
  const displayStats = (filter === 'Paid' || filter === 'Unpaid') && (startDate || endDate) 
    ? filteredStats 
    : stats;

  const renderSummaryCard = (label, value, color) => (
    <View style={[styles.summaryCard, { borderColor: color }]}>
      <Text style={styles.summaryLabel}>{label}</Text>
      <Text style={[styles.summaryValue, { color }]}>{value}</Text>
    </View>
  );

  const renderGroupedConsumer = ({ item }) => (
    <View style={styles.recordCard}>
      <View style={styles.recordHeader}>
        <View style={{ flex: 1 }}>
          <Text style={styles.customerName}>{item.consumer_name || 'Customer'}</Text>
          <Text style={styles.orderId}>
            {item.order_count} {item.order_count === 1 ? 'order' : 'orders'} with outstanding balance
          </Text>
        </View>
        <View style={[styles.statusPill, styles.outstandingPill]}>
          <Text style={[styles.statusText, styles.statusTextOutstanding]}>
            OUTSTANDING
          </Text>
        </View>
      </View>

      {item.consumer_phone && (
        <View style={styles.recordRow}>
          <Ionicons name="call-outline" size={16} color="#90A4AE" />
          <Text style={styles.recordRowText}>{item.consumer_phone}</Text>
        </View>
      )}
      <View style={styles.amountRow}>
        <View style={[styles.amountColumn, { flex: 1 }]}>
          <Text style={styles.amountLabel}>Total Outstanding Balance</Text>
          <Text style={[styles.amountValue, { color: '#FF9800', fontSize: 20 }]}>
            {formatCurrency(item.total_outstanding)}
          </Text>
        </View>
      </View>
    </View>
  );

  const renderRecord = ({ item }) => (
    <View style={styles.recordCard}>
      <View style={styles.recordHeader}>
        <View>
          <Text style={styles.customerName}>{item.consumer_name || 'Customer'}</Text>
          <Text style={styles.orderId}>Order #{item.order_id}</Text>
        </View>
        <View style={[
          styles.statusPill, 
          item.payment_status === 'paid' ? styles.paidPill : 
          item.payment_status === 'outstanding' ? styles.outstandingPill : 
          styles.unpaidPill
        ]}>
          <Text style={[
            styles.statusText,
            item.payment_status === 'paid' ? styles.statusTextPaid :
            item.payment_status === 'outstanding' ? styles.statusTextOutstanding :
            styles.statusTextUnpaid
          ]}>
            {item.payment_status === 'paid' ? 'PAID' : 
             item.payment_status === 'outstanding' ? 'OUTSTANDING' : 'UNPAID'}
          </Text>
        </View>
        <TouchableOpacity style={styles.editButton} onPress={() => openEditModal(item)}>
          <Ionicons name="create-outline" size={20} color="#3578C9" />
        </TouchableOpacity>
      </View>

      <View style={styles.recordRow}>
        <Ionicons name="calendar-outline" size={16} color="#90A4AE" />
        <Text style={styles.recordRowText}>{item.delivery_date || 'No date'}</Text>
      </View>
      {item.consumer_phone && (
        <View style={styles.recordRow}>
          <Ionicons name="call-outline" size={16} color="#90A4AE" />
          <Text style={styles.recordRowText}>{item.consumer_phone}</Text>
        </View>
      )}
      <View style={styles.amountRow}>
        <View style={styles.amountColumn}>
          <Text style={styles.amountLabel}>Amount</Text>
          <Text style={styles.amountValue}>{formatCurrency(item.amount_due)}</Text>
        </View>
        {/* Show Outstanding Balance for unpaid and outstanding records */}
        {(item.payment_status === 'unpaid' || item.payment_status === 'outstanding') && 
         item.outstanding_balance !== null && 
         item.outstanding_balance !== undefined && 
         parseFloat(item.outstanding_balance) > 0 && (
          <View style={styles.amountColumn}>
            <Text style={styles.amountLabel}>Outstanding Balance</Text>
            <Text style={[styles.amountValue, { color: '#FF9800' }]}>
              {formatCurrency(item.outstanding_balance)}
            </Text>
          </View>
        )}
      </View>
      {item.unpaid_reason && (item.payment_status === 'unpaid' || item.payment_status === 'outstanding') && (
        <Text style={styles.unpaidReason}>Reason: {item.unpaid_reason}</Text>
      )}
    </View>
  );

  return (
    <View style={styles.screen}>
      <LinearGradient colors={["#3FE0E8", "#3578C9"]} style={styles.headerGradient}>
        <View style={styles.headerContent}>
          <TouchableOpacity onPress={handleBack} style={styles.headerButton}>
            <Ionicons name="arrow-back" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Payments</Text>
          <View style={styles.headerButton} />
        </View>
      </LinearGradient>

      <View style={styles.container}>
        <View style={styles.summaryRow}>
          {renderSummaryCard('Paid', displayStats ? displayStats.paid_count : '-', '#4CAF50')}
          {renderSummaryCard('Unpaid', displayStats ? displayStats.unpaid_count : '-', '#E53935')}
          {renderSummaryCard('Total', displayStats ? formatCurrency(displayStats.grand_total) : '-', '#3578C9')}
        </View>

        <View style={styles.filterContainer}>
          <ScrollView 
            horizontal 
            showsHorizontalScrollIndicator={false}
            style={styles.filterScrollContainer}
            contentContainerStyle={styles.filterScrollContent}
          >
            {FILTERS.map(option => (
              <React.Fragment key={option}>
                <TouchableOpacity
                  style={[styles.filterChip, filter === option && styles.filterChipActive]}
                  onPress={() => {
                    setFilter(option);
                    // Keep consumer selection when switching filters
                  }}
                >
                  <Text style={[styles.filterChipText, filter === option && styles.filterChipTextActive]}>{option}</Text>
                </TouchableOpacity>
                {option === 'Outstanding' && availableConsumers.length > 0 && (
                  <TouchableOpacity
                    style={styles.consumerDropdownButton}
                    onPress={() => setConsumerDropdownVisible(true)}
                  >
                    <Ionicons name="chevron-down" size={20} color="#3578C9" />
                    {selectedConsumerId && (
                      <Text style={styles.consumerDropdownText} numberOfLines={1}>
                        {availableConsumers.find(c => c.consumer_id === selectedConsumerId)?.consumer_name || 'Select Consumer'}
                      </Text>
                    )}
                  </TouchableOpacity>
                )}
              </React.Fragment>
            ))}
          </ScrollView>
          
          {/* Date Filter for Paid and Unpaid */}
          {(filter === 'Paid' || filter === 'Unpaid') && (
            <View style={styles.dateFilterContainer}>
              <TouchableOpacity
                style={styles.dateFilterButton}
                onPress={() => setShowStartDatePicker(true)}
              >
                <Ionicons name="calendar-outline" size={16} color="#3578C9" />
                <Text style={styles.dateFilterText}>
                  {startDate ? new Date(startDate).toLocaleDateString() : 'Start Date'}
                </Text>
              </TouchableOpacity>
              <Text style={styles.dateFilterSeparator}>to</Text>
              <TouchableOpacity
                style={styles.dateFilterButton}
                onPress={() => setShowEndDatePicker(true)}
              >
                <Ionicons name="calendar-outline" size={16} color="#3578C9" />
                <Text style={styles.dateFilterText}>
                  {endDate ? new Date(endDate).toLocaleDateString() : 'End Date'}
                </Text>
              </TouchableOpacity>
              {(startDate || endDate) && (
                <TouchableOpacity
                  style={styles.clearDateButton}
                  onPress={() => {
                    setStartDate(null);
                    setEndDate(null);
                  }}
                >
                  <Ionicons name="close-circle" size={18} color="#E53935" />
                </TouchableOpacity>
              )}
            </View>
          )}
        </View>

        {loading ? (
          <View style={styles.loader}>
            <ActivityIndicator size="large" color="#3FE0E8" />
          </View>
        ) : (
          <FlatList
            data={displayRecords}
            keyExtractor={item => {
              if (selectedConsumerId) {
                return String(item.delivery_id);
              }
              return filter === 'Outstanding' ? String(item.consumer_id) : String(item.delivery_id);
            }}
            renderItem={filter === 'Outstanding' && !selectedConsumerId ? renderGroupedConsumer : renderRecord}
            contentContainerStyle={styles.listContent}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#3FE0E8" />}
            ListEmptyComponent={
              <View style={styles.emptyState}>
                <Ionicons name="wallet-outline" size={48} color="#B0BEC5" />
                <Text style={styles.emptyTitle}>
                  {`No ${filter.toLowerCase()} payments yet`}
                  {(startDate || endDate) && ' for selected date range'}
                </Text>
              </View>
            }
          />
        )}
      </View>

      <Modal visible={consumerDropdownVisible} transparent animationType="fade">
        <View style={styles.modalBackdrop}>
          <View style={styles.consumerDropdownModal}>
            <View style={styles.consumerDropdownHeader}>
              <Text style={styles.consumerDropdownTitle}>Select Consumer</Text>
              <TouchableOpacity onPress={() => setConsumerDropdownVisible(false)}>
                <Ionicons name="close" size={24} color="#263238" />
              </TouchableOpacity>
            </View>
            <TouchableOpacity
              style={[styles.consumerDropdownItem, !selectedConsumerId && styles.consumerDropdownItemActive]}
              onPress={() => {
                setSelectedConsumerId(null);
                setConsumerDropdownVisible(false);
              }}
            >
              <Text style={[styles.consumerDropdownItemText, !selectedConsumerId && styles.consumerDropdownItemTextActive]}>
                All Consumers
              </Text>
            </TouchableOpacity>
            <FlatList
              data={availableConsumers}
              keyExtractor={item => String(item.consumer_id)}
              renderItem={({ item }) => (
                <TouchableOpacity
                  style={[styles.consumerDropdownItem, selectedConsumerId === item.consumer_id && styles.consumerDropdownItemActive]}
                  onPress={() => {
                    setSelectedConsumerId(item.consumer_id);
                    setConsumerDropdownVisible(false);
                  }}
                >
                  <View style={{ flex: 1 }}>
                    <Text style={[styles.consumerDropdownItemText, selectedConsumerId === item.consumer_id && styles.consumerDropdownItemTextActive]}>
                      {item.consumer_name}
                    </Text>
                    <Text style={styles.consumerDropdownItemSubtext}>
                      {item.order_count} {item.order_count === 1 ? 'order' : 'orders'}
                    </Text>
                  </View>
                </TouchableOpacity>
              )}
            />
          </View>
        </View>
      </Modal>

      <Modal visible={editModalVisible} transparent animationType="slide">
        <View style={styles.modalBackdrop}>
          <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.modalWrapper}>
            <View style={styles.modalCard}>
              <Text style={styles.modalTitle}>Update Payment</Text>
              <Text style={styles.modalSubtitle}>{selectedRecord?.consumer_name || 'Customer'}</Text>
              <Text style={styles.modalOrderId}>Delivery #{selectedRecord?.delivery_id}</Text>

              <View style={styles.statusToggleRow}>
                <TouchableOpacity
                  style={[styles.statusToggle, editStatus === 'paid' && styles.statusToggleActive]}
                  onPress={() => setEditStatus('paid')}
                >
                  <Text style={[styles.statusToggleText, editStatus === 'paid' && styles.statusToggleTextActive]}>Paid</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.statusToggle, editStatus === 'outstanding' && styles.statusToggleActive]}
                  onPress={() => setEditStatus('outstanding')}
                >
                  <Text style={[styles.statusToggleText, editStatus === 'outstanding' && styles.statusToggleTextActive]}>Outstanding</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.statusToggle, editStatus === 'unpaid' && styles.statusToggleActive]}
                  onPress={() => setEditStatus('unpaid')}
                >
                  <Text style={[styles.statusToggleText, editStatus === 'unpaid' && styles.statusToggleTextActive]}>Unpaid</Text>
                </TouchableOpacity>
              </View>

              {editStatus === 'paid' ? (
                <View style={styles.formGroup}>
                  <Text style={styles.inputLabel}>Amount Received</Text>
                  <TextInput
                    style={styles.input}
                    value={editAmount}
                    onChangeText={setEditAmount}
                    keyboardType="numeric"
                    placeholder="0.00"
                  />
                </View>
              ) : editStatus === 'outstanding' ? (
                <View style={styles.formGroup}>
                  <Text style={styles.inputLabel}>Partial Payment Received</Text>
                  <TextInput
                    style={styles.input}
                    value={editAmount}
                    onChangeText={setEditAmount}
                    keyboardType="numeric"
                    placeholder="0.00"
                  />
                  {selectedRecord && (
                    <Text style={styles.inputHint}>
                      Total: {formatCurrency(selectedRecord.amount_due ?? selectedRecord.payment_amount ?? 0)}
                    </Text>
                  )}
                </View>
              ) : (
                <View style={styles.formGroup}>
                  <Text style={styles.inputLabel}>Reason / Notes</Text>
                  <TextInput
                    style={[styles.input, styles.multilineInput]}
                    value={editReason}
                    onChangeText={setEditReason}
                    placeholder="Enter reason"
                    multiline
                  />
                </View>
              )}

              <View style={styles.modalActions}>
                <TouchableOpacity style={styles.modalButton} onPress={closeEditModal} disabled={editLoading}>
                  <Text style={styles.modalButtonText}>Cancel</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.modalButton, styles.modalButtonPrimary]}
                  onPress={submitPaymentUpdate}
                  disabled={editLoading}
                >
                  {editLoading ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={[styles.modalButtonText, styles.modalButtonTextPrimary]}>Save</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      {/* Date Pickers */}
      {showStartDatePicker && Platform.OS === 'android' && (
        <DateTimePicker
          value={startDate || new Date()}
          mode="date"
          display="default"
          onChange={(event, selectedDate) => {
            setShowStartDatePicker(false);
            if (selectedDate) {
              setStartDate(selectedDate);
            }
          }}
        />
      )}
      {showStartDatePicker && Platform.OS === 'ios' && (
        <Modal
          visible={showStartDatePicker}
          transparent
          animationType="slide"
          onRequestClose={() => setShowStartDatePicker(false)}
        >
          <View style={styles.pickerModalOverlay}>
            <View style={styles.pickerModalContent}>
              <View style={styles.pickerModalHeader}>
                <Text style={styles.pickerModalTitle}>Select Start Date</Text>
                <TouchableOpacity onPress={() => setShowStartDatePicker(false)}>
                  <Text style={styles.pickerModalDone}>Done</Text>
                </TouchableOpacity>
              </View>
              <DateTimePicker
                value={startDate || new Date()}
                mode="date"
                display="spinner"
                onChange={(event, selectedDate) => {
                  if (selectedDate) {
                    setStartDate(selectedDate);
                  }
                  setShowStartDatePicker(false);
                }}
                style={styles.pickerStyle}
              />
            </View>
          </View>
        </Modal>
      )}

      {showEndDatePicker && Platform.OS === 'android' && (
        <DateTimePicker
          value={endDate || new Date()}
          mode="date"
          display="default"
          onChange={(event, selectedDate) => {
            setShowEndDatePicker(false);
            if (selectedDate) {
              setEndDate(selectedDate);
            }
          }}
        />
      )}
      {showEndDatePicker && Platform.OS === 'ios' && (
        <Modal
          visible={showEndDatePicker}
          transparent
          animationType="slide"
          onRequestClose={() => setShowEndDatePicker(false)}
        >
          <View style={styles.pickerModalOverlay}>
            <View style={styles.pickerModalContent}>
              <View style={styles.pickerModalHeader}>
                <Text style={styles.pickerModalTitle}>Select End Date</Text>
                <TouchableOpacity onPress={() => setShowEndDatePicker(false)}>
                  <Text style={styles.pickerModalDone}>Done</Text>
                </TouchableOpacity>
              </View>
              <DateTimePicker
                value={endDate || new Date()}
                mode="date"
                display="spinner"
                onChange={(event, selectedDate) => {
                  if (selectedDate) {
                    setEndDate(selectedDate);
                  }
                  setShowEndDatePicker(false);
                }}
                style={styles.pickerStyle}
              />
            </View>
          </View>
        </Modal>
      )}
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
    paddingTop: 12,
  },
  headerGradient: {
    paddingTop: 52,
    paddingBottom: 18,
    paddingHorizontal: 16,
  },
  headerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerTitle: {
    color: '#fff',
    fontSize: 20,
    fontWeight: 'bold',
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  summaryCard: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 12,
    marginHorizontal: 4,
    borderWidth: 2,
  },
  summaryLabel: {
    color: '#90A4AE',
    fontSize: 12,
    textTransform: 'uppercase',
  },
  summaryValue: {
    fontSize: 18,
    fontWeight: 'bold',
    marginTop: 6,
  },
  filterContainer: {
    marginBottom: 12,
  },
  filterScrollContainer: {
    flexGrow: 0,
  },
  filterScrollContent: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 16,
  },
  filterScroll: {
    flexDirection: 'row',
    flexWrap: 'nowrap',
    alignItems: 'center',
  },
  consumerDropdownButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#3578C9',
    marginLeft: 10,
    flexShrink: 0,
  },
  consumerDropdownText: {
    color: '#3578C9',
    fontWeight: '600',
    fontSize: 12,
    marginLeft: 4,
    flexShrink: 1,
  },
  filterChip: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 18,
    backgroundColor: '#E0F2F1',
    marginRight: 10,
  },
  filterChipActive: {
    backgroundColor: '#3FE0E8',
  },
  filterChipText: {
    color: '#009688',
    fontWeight: '600',
  },
  filterChipTextActive: {
    color: '#fff',
  },
  loader: {
    flex: 1,
    justifyContent: 'center',
  },
  listContent: {
    paddingBottom: 40,
  },
  recordCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    elevation: 2,
  },
  recordHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
    alignItems: 'center',
  },
  customerName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#263238',
  },
  orderId: {
    color: '#78909C',
    fontSize: 12,
  },
  statusPill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
  },
  paidPill: {
    backgroundColor: '#E8F5E9',
  },
  unpaidPill: {
    backgroundColor: '#FFEBEE',
  },
  outstandingPill: {
    backgroundColor: '#FFF3E0',
  },
  statusText: {
    fontSize: 12,
    fontWeight: '700',
  },
  statusTextPaid: {
    color: '#1B5E20',
  },
  statusTextUnpaid: {
    color: '#C62828',
  },
  statusTextOutstanding: {
    color: '#E65100',
  },
  recordRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 4,
  },
  recordRowText: {
    marginLeft: 6,
    color: '#607D8B',
    fontSize: 13,
  },
  amountRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginTop: 12,
  },
  amountColumn: {
    flex: 1,
    alignItems: 'flex-start',
  },
  amountLabel: {
    color: '#607D8B',
    fontWeight: '600',
    fontSize: 12,
    marginBottom: 4,
  },
  amountValue: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#3578C9',
  },
  unpaidReason: {
    color: '#E53935',
    fontSize: 12,
    marginTop: 8,
  },
  editButton: {
    marginLeft: 8,
    padding: 4,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 60,
  },
  emptyTitle: {
    marginTop: 10,
    color: '#90A4AE',
    fontWeight: '600',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  modalWrapper: {
    width: '100%',
  },
  modalCard: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#263238',
  },
  modalSubtitle: {
    marginTop: 4,
    fontSize: 16,
    color: '#546E7A',
  },
  modalOrderId: {
    fontSize: 12,
    color: '#90A4AE',
    marginTop: 2,
  },
  statusToggleRow: {
    flexDirection: 'row',
    marginTop: 16,
  },
  statusToggle: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CFD8DC',
    alignItems: 'center',
    marginHorizontal: 4,
  },
  statusToggleActive: {
    backgroundColor: '#3578C9',
    borderColor: '#3578C9',
  },
  statusToggleText: {
    color: '#546E7A',
    fontWeight: '600',
  },
  statusToggleTextActive: {
    color: '#fff',
  },
  formGroup: {
    marginTop: 16,
  },
  inputLabel: {
    color: '#607D8B',
    fontWeight: '600',
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: '#CFD8DC',
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 16,
    backgroundColor: '#F9FBFC',
  },
  inputHint: {
    marginTop: 4,
    fontSize: 12,
    color: '#90A4AE',
  },
  multilineInput: {
    height: 100,
    textAlignVertical: 'top',
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 24,
  },
  modalButton: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CFD8DC',
    alignItems: 'center',
    marginHorizontal: 4,
  },
  modalButtonPrimary: {
    backgroundColor: '#3578C9',
    borderColor: '#3578C9',
  },
  modalButtonText: {
    color: '#607D8B',
    fontWeight: '600',
  },
  modalButtonTextPrimary: {
    color: '#fff',
  },
  consumerDropdownModal: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '70%',
    paddingBottom: 20,
  },
  consumerDropdownHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#E0E0E0',
  },
  consumerDropdownTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#263238',
  },
  consumerDropdownItem: {
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F5F5F5',
  },
  consumerDropdownItemActive: {
    backgroundColor: '#E3F2FD',
  },
  consumerDropdownItemText: {
    fontSize: 16,
    color: '#263238',
    fontWeight: '500',
  },
  consumerDropdownItemTextActive: {
    color: '#3578C9',
    fontWeight: '600',
  },
  consumerDropdownItemSubtext: {
    fontSize: 12,
    color: '#90A4AE',
    marginTop: 4,
  },
  dateFilterContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 12,
    paddingHorizontal: 4,
  },
  dateFilterButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#3578C9',
    marginRight: 8,
  },
  dateFilterText: {
    color: '#3578C9',
    fontSize: 12,
    fontWeight: '600',
    marginLeft: 6,
  },
  dateFilterSeparator: {
    color: '#607D8B',
    fontSize: 12,
    marginHorizontal: 4,
  },
  clearDateButton: {
    marginLeft: 8,
    padding: 4,
  },
  pickerModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  pickerModalContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingBottom: 20,
  },
  pickerModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#E0E0E0',
  },
  pickerModalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#263238',
  },
  pickerModalDone: {
    fontSize: 16,
    color: '#3578C9',
    fontWeight: '600',
  },
  pickerStyle: {
    width: '100%',
    height: 200,
  },
});

