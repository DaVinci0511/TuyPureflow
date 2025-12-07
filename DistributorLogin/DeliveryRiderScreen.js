import React, { useEffect, useState, useRef } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, TextInput, TouchableOpacity, Alert, RefreshControl, Modal, Pressable } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { API_BASE_URL } from '../config/api';
import { useFocusEffect } from '@react-navigation/native';

export default function DeliveryRiderScreen({ route, navigation }) {
  const distributor = route?.params?.distributor;
  const backPressingRef = useRef(false);
  const [riders, setRiders] = useState([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [dropdownVisible, setDropdownVisible] = useState({});
  const [selectedRiderForDropdown, setSelectedRiderForDropdown] = useState(null);

  const handleBackPress = () => {
    if (backPressingRef.current) return;
    backPressingRef.current = true;
    navigation.goBack();
    setTimeout(() => { backPressingRef.current = false; }, 600);
  };

  const fetchRiders = async () => {
    if (!distributor?.distributor_id) return;
    
    setLoading(true);
    setError('');
    
    try {
      const response = await fetch(`${API_BASE_URL}/get_riders.php?distributor_id=${distributor.distributor_id}`);
      const text = await response.text();
      const data = text ? JSON.parse(text) : null;
      
      if (data && data.success && Array.isArray(data.riders)) {
        setRiders(data.riders);
      } else {
        setRiders([]);
        if (data && data.error) {
          setError(data.error);
        }
      }
    } catch (err) {
      console.error('Error fetching riders:', err);
      setError('Failed to fetch riders.');
      setRiders([]);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  useFocusEffect(
    React.useCallback(() => {
      fetchRiders();
    }, [distributor?.distributor_id])
  );

  const onRefresh = React.useCallback(() => {
    setRefreshing(true);
    fetchRiders();
  }, [distributor?.distributor_id]);

  const handleUpdateStatus = async (riderId, newStatus) => {
    const statusText = newStatus === 'Approved' ? 'approve' : 'reject';
    
    Alert.alert(
      `${statusText.charAt(0).toUpperCase() + statusText.slice(1)} Rider`,
      `Are you sure you want to ${statusText} this rider?`,
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: statusText.charAt(0).toUpperCase() + statusText.slice(1),
          style: newStatus === 'Approved' ? 'default' : 'destructive',
          onPress: async () => {
            try {
              const response = await fetch(`${API_BASE_URL}/update_rider_status.php`, {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                },
                body: JSON.stringify({
                  rider_id: riderId,
                  distributor_id: distributor.distributor_id,
                  status: newStatus,
                }),
              });
              
              const text = await response.text();
              const data = text ? JSON.parse(text) : null;
              
              if (data && data.success) {
                Alert.alert('Success', `Rider ${statusText}d successfully.`);
                fetchRiders(); // Refresh the list
              } else {
                Alert.alert('Error', data?.error || `Failed to ${statusText} rider.`);
              }
            } catch (err) {
              console.error('Error updating rider status:', err);
              Alert.alert('Error', `Failed to ${statusText} rider. Please try again.`);
            }
          },
        },
      ]
    );
  };

  const handleUpdateActiveStatus = async (riderId, newActiveStatus) => {
    // Close dropdown
    setDropdownVisible(prev => ({ ...prev, [riderId]: false }));
    
    try {
      const response = await fetch(`${API_BASE_URL}/update_rider_active_status.php`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          rider_id: riderId,
          distributor_id: distributor.distributor_id,
          is_active: newActiveStatus,
        }),
      });
      
      const text = await response.text();
      const data = text ? JSON.parse(text) : null;
      
      if (data && data.success) {
        fetchRiders(); // Refresh the list
      } else {
        Alert.alert('Error', data?.error || 'Failed to update rider account status.');
      }
    } catch (err) {
      console.error('Error updating rider active status:', err);
      Alert.alert('Error', 'Failed to update rider account status. Please try again.');
    }
  };

  const toggleDropdown = (riderId, rider) => {
    if (dropdownVisible[riderId]) {
      // Close dropdown
      setDropdownVisible(prev => ({ ...prev, [riderId]: false }));
      setSelectedRiderForDropdown(null);
    } else {
      // Close all other dropdowns first
      setDropdownVisible({});
      // Open this dropdown
      setDropdownVisible({ [riderId]: true });
      setSelectedRiderForDropdown(rider);
    }
  };

  const filteredRiders = riders.filter(r => {
    const q = search.toLowerCase();
    return (
      (r.name || '').toLowerCase().includes(q) ||
      (r.email || '').toLowerCase().includes(q) ||
      (r.phone || '').toLowerCase().includes(q) ||
      (r.vehicle_type || '').toLowerCase().includes(q) ||
      (r.plate_number || '').toLowerCase().includes(q)
    );
  });

  const getStatusColor = (status) => {
    if (!status || status === '') return '#888';
    const statusLower = status.toLowerCase();
    if (statusLower === 'approved') return '#4CAF50';
    if (statusLower === 'pending') return '#FF9800';
    if (statusLower === 'rejected') return '#F44336';
    return '#888';
  };

  const getStatusBadgeStyle = (status) => {
    const color = getStatusColor(status);
    return {
      backgroundColor: color + '20',
      borderColor: color,
      borderWidth: 1,
    };
  };

  const getStatusTextStyle = (status) => {
    const color = getStatusColor(status);
    return { color };
  };

  const getActiveStatusColor = (isActive) => {
    if (!isActive) return '#888';
    const statusLower = (isActive || '').toLowerCase();
    if (statusLower === 'active') return '#4CAF50';
    if (statusLower === 'inactive') return '#F44336';
    return '#888';
  };

  const getActiveStatusBadgeStyle = (isActive) => {
    const color = getActiveStatusColor(isActive);
    return {
      backgroundColor: color + '20',
      borderColor: color,
      borderWidth: 1,
    };
  };

  const getActiveStatusTextStyle = (isActive) => {
    const color = getActiveStatusColor(isActive);
    return { color };
  };

  const pendingRiders = filteredRiders.filter(r => !r.status || r.status.toLowerCase() === 'pending' || r.status === '');
  const approvedRiders = filteredRiders.filter(r => r.status && r.status.toLowerCase() === 'approved');
  const rejectedRiders = filteredRiders.filter(r => r.status && r.status.toLowerCase() === 'rejected');

  return (
    <View style={styles.container}>
      <LinearGradient colors={["#3FE0E8", "#3578C9"]} style={styles.header}>
        <TouchableOpacity onPress={handleBackPress} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Delivery Riders</Text>
      </LinearGradient>
      
      <ScrollView 
        style={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#3578C9" />
        }
        onScrollBeginDrag={() => {
          // Close all dropdowns when scrolling
          setDropdownVisible({});
        }}
      >
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Rider Management</Text>
          <Text style={styles.cardText}>Manage and approve delivery riders for your shop.</Text>
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Text style={styles.statNumber}>{pendingRiders.length}</Text>
            <Text style={styles.statLabel}>Pending</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statNumber}>{approvedRiders.length}</Text>
            <Text style={styles.statLabel}>Approved</Text>
          </View>
          <View style={styles.statCard}>
            <Text style={styles.statNumber}>{rejectedRiders.length}</Text>
            <Text style={styles.statLabel}>Rejected</Text>
          </View>
        </View>

        <TextInput
          style={styles.searchBar}
          placeholder="Search by name, email, phone, vehicle..."
          value={search}
          onChangeText={setSearch}
        />

        {loading && !refreshing && (
          <ActivityIndicator size="large" color="#3578C9" style={{ marginTop: 20 }} />
        )}

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        {pendingRiders.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>Pending Approval ({pendingRiders.length})</Text>
            {pendingRiders.map((rider) => (
              <View key={rider.rider_id} style={styles.riderCard}>
                <View style={styles.riderHeader}>
                  <View style={styles.riderInfo}>
                    <Text style={styles.riderName}>{rider.name}</Text>
                    <View style={[styles.statusBadge, getStatusBadgeStyle(rider.status || 'Pending')]}>
                      <Text style={[styles.statusText, getStatusTextStyle(rider.status || 'Pending')]}>
                        {rider.status || 'Pending'}
                      </Text>
                    </View>
                  </View>
                </View>
                
                <View style={styles.riderDetails}>
                  {rider.email && (
                    <View style={styles.detailRow}>
                      <Ionicons name="mail-outline" size={16} color="#888" />
                      <Text style={styles.detailText}>{rider.email}</Text>
                    </View>
                  )}
                  {rider.phone && (
                    <View style={styles.detailRow}>
                      <Ionicons name="call-outline" size={16} color="#888" />
                      <Text style={styles.detailText}>{rider.phone}</Text>
                    </View>
                  )}
                  {rider.vehicle_type && (
                    <View style={styles.detailRow}>
                      <Ionicons name="car-outline" size={16} color="#888" />
                      <Text style={styles.detailText}>{rider.vehicle_type}</Text>
                    </View>
                  )}
                  {rider.plate_number && (
                    <View style={styles.detailRow}>
                      <Ionicons name="receipt-outline" size={16} color="#888" />
                      <Text style={styles.detailText}>Plate: {rider.plate_number}</Text>
                    </View>
                  )}
                </View>

                <View style={styles.actionButtons}>
                  <TouchableOpacity
                    style={[styles.actionButton, styles.rejectButton]}
                    onPress={() => handleUpdateStatus(rider.rider_id, 'Rejected')}
                  >
                    <Text style={styles.rejectButtonText}>Reject</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.actionButton, styles.approveButton]}
                    onPress={() => handleUpdateStatus(rider.rider_id, 'Approved')}
                  >
                    <Text style={styles.approveButtonText}>Approve</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))}
          </>
        )}

        {approvedRiders.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>Approved Riders ({approvedRiders.length})</Text>
            {approvedRiders.map((rider) => (
              <View key={rider.rider_id} style={styles.riderCard}>
                <View style={styles.riderHeader}>
                  <View style={styles.riderInfo}>
                    <Text style={styles.riderName}>{rider.name}</Text>
                    <View style={[styles.statusBadge, getStatusBadgeStyle(rider.status)]}>
                      <Text style={[styles.statusText, getStatusTextStyle(rider.status)]}>
                        {rider.status}
                      </Text>
                    </View>
                  </View>
                </View>
                
                <View style={styles.riderDetails}>
                  {rider.email && (
                    <View style={styles.detailRow}>
                      <Ionicons name="mail-outline" size={16} color="#888" />
                      <Text style={styles.detailText}>{rider.email}</Text>
                    </View>
                  )}
                  {rider.phone && (
                    <View style={styles.detailRow}>
                      <Ionicons name="call-outline" size={16} color="#888" />
                      <Text style={styles.detailText}>{rider.phone}</Text>
                    </View>
                  )}
                  {rider.vehicle_type && (
                    <View style={styles.detailRow}>
                      <Ionicons name="car-outline" size={16} color="#888" />
                      <Text style={styles.detailText}>{rider.vehicle_type}</Text>
                    </View>
                  )}
                  {rider.plate_number && (
                    <View style={styles.detailRow}>
                      <Ionicons name="receipt-outline" size={16} color="#888" />
                      <Text style={styles.detailText}>Plate: {rider.plate_number}</Text>
                    </View>
                  )}
                  <View style={styles.detailRow}>
                    <Ionicons name="person-circle-outline" size={16} color="#888" />
                    <View style={[styles.statusBadge, getActiveStatusBadgeStyle(rider.is_active || 'Active')]}>
                      <Text style={[styles.statusText, getActiveStatusTextStyle(rider.is_active || 'Active')]}>
                        Account: {rider.is_active || 'Active'}
                      </Text>
                    </View>
                  </View>
                </View>

                <View style={styles.activeStatusContainer}>
                  <Text style={styles.activeStatusLabel}>Account Status:</Text>
                  <View style={styles.dropdownWrapper}>
                    <TouchableOpacity
                      style={styles.dropdownButton}
                      onPress={() => toggleDropdown(rider.rider_id, rider)}
                    >
                      <Text style={styles.dropdownButtonText}>
                        {rider.is_active || 'Active'}
                      </Text>
                      <Ionicons 
                        name={dropdownVisible[rider.rider_id] ? "chevron-up" : "chevron-down"} 
                        size={20} 
                        color="#3578C9" 
                      />
                    </TouchableOpacity>
                  </View>
                </View>
              </View>
            ))}
          </>
        )}

        {rejectedRiders.length > 0 && (
          <>
            <Text style={styles.sectionTitle}>Rejected Riders ({rejectedRiders.length})</Text>
            {rejectedRiders.map((rider) => (
              <View key={rider.rider_id} style={styles.riderCard}>
                <View style={styles.riderHeader}>
                  <View style={styles.riderInfo}>
                    <Text style={styles.riderName}>{rider.name}</Text>
                    <View style={[styles.statusBadge, getStatusBadgeStyle(rider.status)]}>
                      <Text style={[styles.statusText, getStatusTextStyle(rider.status)]}>
                        {rider.status}
                      </Text>
                    </View>
                  </View>
                </View>
                
                <View style={styles.riderDetails}>
                  {rider.email && (
                    <View style={styles.detailRow}>
                      <Ionicons name="mail-outline" size={16} color="#888" />
                      <Text style={styles.detailText}>{rider.email}</Text>
                    </View>
                  )}
                  {rider.phone && (
                    <View style={styles.detailRow}>
                      <Ionicons name="call-outline" size={16} color="#888" />
                      <Text style={styles.detailText}>{rider.phone}</Text>
                    </View>
                  )}
                  {rider.vehicle_type && (
                    <View style={styles.detailRow}>
                      <Ionicons name="car-outline" size={16} color="#888" />
                      <Text style={styles.detailText}>{rider.vehicle_type}</Text>
                    </View>
                  )}
                  {rider.plate_number && (
                    <View style={styles.detailRow}>
                      <Ionicons name="receipt-outline" size={16} color="#888" />
                      <Text style={styles.detailText}>Plate: {rider.plate_number}</Text>
                    </View>
                  )}
                </View>
              </View>
            ))}
          </>
        )}

        {!loading && filteredRiders.length === 0 && !error && (
          <Text style={styles.emptyText}>No riders found.</Text>
        )}
      </ScrollView>

      {/* Dropdown Modal */}
      <Modal
        transparent={true}
        visible={selectedRiderForDropdown !== null && dropdownVisible[selectedRiderForDropdown?.rider_id]}
        animationType="fade"
        onRequestClose={() => {
          setDropdownVisible({});
          setSelectedRiderForDropdown(null);
        }}
      >
        <Pressable
          style={styles.modalOverlay}
          onPress={() => {
            setDropdownVisible({});
            setSelectedRiderForDropdown(null);
          }}
        >
          <View style={styles.modalDropdownContainer}>
            <Pressable onPress={(e) => e.stopPropagation()}>
              <View style={styles.dropdownMenu}>
                <TouchableOpacity
                  style={[
                    styles.dropdownItem,
                    (selectedRiderForDropdown?.is_active || 'Active') === 'Active' && styles.dropdownItemSelected
                  ]}
                  onPress={() => {
                    if (selectedRiderForDropdown) {
                      handleUpdateActiveStatus(selectedRiderForDropdown.rider_id, 'Active');
                      setDropdownVisible({});
                      setSelectedRiderForDropdown(null);
                    }
                  }}
                >
                  <Text style={[
                    styles.dropdownItemText,
                    (selectedRiderForDropdown?.is_active || 'Active') === 'Active' && styles.dropdownItemTextSelected
                  ]}>
                    Active
                  </Text>
                  {(selectedRiderForDropdown?.is_active || 'Active') === 'Active' && (
                    <Ionicons name="checkmark" size={20} color="#3578C9" />
                  )}
                </TouchableOpacity>
                <View style={styles.dropdownDivider} />
                <TouchableOpacity
                  style={[
                    styles.dropdownItem,
                    selectedRiderForDropdown?.is_active === 'Inactive' && styles.dropdownItemSelected
                  ]}
                  onPress={() => {
                    if (selectedRiderForDropdown) {
                      handleUpdateActiveStatus(selectedRiderForDropdown.rider_id, 'Inactive');
                      setDropdownVisible({});
                      setSelectedRiderForDropdown(null);
                    }
                  }}
                >
                  <Text style={[
                    styles.dropdownItemText,
                    selectedRiderForDropdown?.is_active === 'Inactive' && styles.dropdownItemTextSelected
                  ]}>
                    Inactive
                  </Text>
                  {selectedRiderForDropdown?.is_active === 'Inactive' && (
                    <Ionicons name="checkmark" size={20} color="#3578C9" />
                  )}
                </TouchableOpacity>
              </View>
            </Pressable>
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f4f7fb',
  },
  header: {
    paddingTop: 50,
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
    borderRadius: 12,
    padding: 20,
    marginBottom: 15,
    elevation: 2,
    shadowColor: '#3578C9',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  cardTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#3578C9',
    marginBottom: 10,
  },
  cardText: {
    fontSize: 16,
    color: '#666',
    lineHeight: 24,
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 15,
  },
  statCard: {
    flex: 1,
    backgroundColor: '#fff',
    borderRadius: 10,
    padding: 15,
    marginHorizontal: 4,
    alignItems: 'center',
    elevation: 2,
    shadowColor: '#3578C9',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
  },
  statNumber: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#3578C9',
    marginBottom: 4,
  },
  statLabel: {
    fontSize: 12,
    color: '#888',
    fontWeight: '500',
  },
  searchBar: {
    backgroundColor: '#fff',
    borderRadius: 8,
    padding: 12,
    marginBottom: 16,
    fontSize: 16,
    borderWidth: 1,
    borderColor: '#e0eaf0',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#3578C9',
    marginTop: 10,
    marginBottom: 10,
  },
  riderCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    elevation: 2,
    shadowColor: '#3578C9',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    overflow: 'visible',
  },
  riderHeader: {
    marginBottom: 12,
  },
  riderInfo: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  riderName: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#222',
    flex: 1,
  },
  statusBadge: {
    paddingHorizontal: 12,
    paddingVertical: 4,
    borderRadius: 12,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
  },
  riderDetails: {
    marginBottom: 12,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  detailText: {
    fontSize: 14,
    color: '#666',
    marginLeft: 8,
  },
  actionButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    gap: 10,
  },
  actionButton: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 8,
    minWidth: 100,
    alignItems: 'center',
  },
  rejectButton: {
    backgroundColor: '#F44336',
  },
  approveButton: {
    backgroundColor: '#4CAF50',
  },
  rejectButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 14,
  },
  approveButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 14,
  },
  errorText: {
    color: '#F44336',
    marginTop: 10,
    textAlign: 'center',
  },
  emptyText: {
    color: '#666',
    marginTop: 20,
    textAlign: 'center',
    fontSize: 16,
  },
  activeStatusContainer: {
    marginTop: 12,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: '#e0eaf0',
  },
  activeStatusLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#222',
    marginBottom: 8,
  },
  dropdownWrapper: {
    position: 'relative',
  },
  dropdownButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#fff',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#3578C9',
    paddingHorizontal: 16,
    paddingVertical: 12,
    minHeight: 48,
    width: '100%',
  },
  dropdownButtonText: {
    fontSize: 16,
    color: '#222',
    fontWeight: '500',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.3)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalDropdownContainer: {
    width: '80%',
    maxWidth: 300,
  },
  dropdownMenu: {
    backgroundColor: '#fff',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#3578C9',
    overflow: 'hidden',
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
  },
  dropdownItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: '#fff',
  },
  dropdownItemSelected: {
    backgroundColor: '#E3F2FD',
  },
  dropdownItemText: {
    fontSize: 16,
    color: '#222',
    fontWeight: '500',
  },
  dropdownItemTextSelected: {
    color: '#3578C9',
    fontWeight: '600',
  },
  dropdownDivider: {
    height: 1,
    backgroundColor: '#e0eaf0',
    marginHorizontal: 0,
  },
});

