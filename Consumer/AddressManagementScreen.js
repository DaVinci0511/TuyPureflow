import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  Modal,
  TextInput,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { API_BASE_URL } from '../config/api';
import * as Location from 'expo-location';
import MapView, { Marker } from 'react-native-maps';
import AsyncStorage from '@react-native-async-storage/async-storage';

export default function AddressManagementScreen({ navigation, route }) {
  const consumer_id = route?.params?.user?.consumer_id || route?.params?.consumer_id;
  const [allAddresses, setAllAddresses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [mapPickerVisible, setMapPickerVisible] = useState(false);
  const [mapRegion, setMapRegion] = useState(null);
  const [pickedCoords, setPickedCoords] = useState(null);
  const [isMapInitializing, setIsMapInitializing] = useState(false);
  const [zipOverride, setZipOverride] = useState('');
  const [newAddress, setNewAddress] = useState({
    name: '',
    contact_number: '',
    street: '',
    barangay: '',
    is_default: false,
  });
  const [selectedAddressDetails, setSelectedAddressDetails] = useState(null);
  const [showAddressDetailsModal, setShowAddressDetailsModal] = useState(false);
  const [editingAddress, setEditingAddress] = useState(null);
  const [editingCoords, setEditingCoords] = useState(null);
  const [showMapPickerForEdit, setShowMapPickerForEdit] = useState(false);
  const [isGettingLocation, setIsGettingLocation] = useState(false);

  useEffect(() => {
    if (consumer_id) {
      setLoading(true);
      // First sync addresses from orders, then fetch all addresses from database, then load from AsyncStorage, then fetch registered address
      syncAddressesFromOrders().then(() => {
        fetchAllAddressesFromDB().then(() => {
          loadSavedAddresses().then(() => {
            fetchUserAddress();
          });
        });
      });
    }
  }, [consumer_id]);

  // Sync addresses from orders table to address table
  const syncAddressesFromOrders = async () => {
    if (!consumer_id) return;
    try {
      const response = await fetch(`${API_BASE_URL}/sync_addresses_from_orders.php?consumer_id=${consumer_id}`);
      const text = await response.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch (e) {
        console.error('AddressManagement: Invalid JSON response for sync:', text.substring(0, 200));
        return;
      }
      if (data.success && data.synced > 0) {
        console.log(`Synced ${data.synced} addresses from orders`);
      }
    } catch (error) {
      console.error('AddressManagement: Error syncing addresses from orders:', error);
      // Don't show error to user, just log it
    }
  };

  // Fetch all addresses from database (same as CartCheckoutScreen)
  const fetchAllAddressesFromDB = async () => {
    if (!consumer_id) return;
    try {
      const response = await fetch(`${API_BASE_URL}/get_all_consumer_addresses.php?consumer_id=${consumer_id}`);
      const text = await response.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch (e) {
        console.error('AddressManagement: Invalid JSON response:', text.substring(0, 200));
        return;
      }
      
      if (data.success && data.addresses && data.addresses.length > 0) {
        // Convert database addresses to the format expected by the screen
        const dbAddresses = data.addresses.map((addr) => ({
          address_id: addr.address_id,
          name: addr.name || '',
          contact_number: addr.contact_number || '',
          street: addr.street || '',
          barangay: addr.barangay || '',
          city: addr.city || '',
          region: addr.region || '',
          zip_code: addr.zip_code || '',
          latitude: addr.latitude || null,
          longitude: addr.longitude || null,
          is_default: addr.is_default === true,
          full_address: addr.full_address || `${addr.street || ''}, ${addr.barangay || ''}, ${addr.city || ''}, ${addr.region || ''} ${addr.zip_code || ''}`.trim(),
          coordinates: addr.coordinates || (addr.latitude && addr.longitude ? `${addr.latitude}, ${addr.longitude}` : null),
        }));
        
        // Merge with existing addresses, avoiding duplicates
        setAllAddresses(prev => {
          const existingIds = new Set(prev.map(a => a.address_id));
          const newAddresses = dbAddresses.filter(a => !existingIds.has(a.address_id));
          return [...prev, ...newAddresses];
        });
      }
    } catch (error) {
      console.error('AddressManagement: Error fetching addresses from database:', error);
    }
  };

  // Load saved addresses from AsyncStorage (same as CartCheckoutScreen)
  const loadSavedAddresses = async () => {
    try {
      if (consumer_id) {
        const savedAddresses = await AsyncStorage.getItem(`addresses_${consumer_id}`);
        if (savedAddresses) {
          const parsedAddresses = JSON.parse(savedAddresses);
          // Convert AsyncStorage addresses to the format expected by AddressManagementScreen
          const convertedAddresses = parsedAddresses
            .filter(addr => !addr.isRegistered || addr.id !== 0) // Exclude registered address (will be added separately)
            .map(addr => {
              // Only use address_id if it's a valid database ID (greater than 0)
              // If it's from AsyncStorage and doesn't have a database ID, it can't be set as default
              const dbAddressId = addr.address_id && addr.address_id > 0 ? addr.address_id : null;
              return {
                address_id: dbAddressId || addr.id || null, // Keep id for reference but mark as non-database
                name: addr.name || '',
                contact_number: addr.contact_number || '',
                street: addr.street || '',
                barangay: addr.barangay || '',
                city: addr.city || 'Tuy',
                region: addr.region || addr.province || 'Batangas',
                zip_code: addr.zip_code || '',
                latitude: addr.latitude || null,
                longitude: addr.longitude || null,
                is_default: false, // AsyncStorage addresses are not defaults
                full_address: addr.address || '',
                coordinates: addr.map || (addr.latitude && addr.longitude ? `${addr.latitude}, ${addr.longitude}` : null),
                isFromAsyncStorage: !dbAddressId, // Flag to identify addresses not in database
              };
            });
          
          setAllAddresses(prev => {
            const existingIds = new Set(prev.map(a => a.address_id));
            const newAddresses = convertedAddresses.filter(a => !existingIds.has(a.address_id));
            return [...prev, ...newAddresses];
          });
        }
      }
    } catch (error) {
      console.log('AddressManagement: Error loading saved addresses:', error);
    }
  };

  // Fetch user's registered address (same as CartCheckoutScreen)
  const fetchUserAddress = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/get_consumer_profile.php?consumer_id=${consumer_id}`);
      const text = await response.text();
      let data;
      try {
        data = JSON.parse(text);
      } catch (e) {
        console.error('AddressManagement: Invalid JSON response for profile:', text.substring(0, 200));
        return;
      }
      
      if (data.success && data.user?.address) {
        const userAddress = data.user.address;
        const formattedAddress = `${userAddress.street || ''}, ${userAddress.city || ''}, ${userAddress.region || userAddress.province || ''} ${userAddress.zip_code || ''}`.trim();
        const formattedMap = `${userAddress.latitude || ''}, ${userAddress.longitude || ''}`;
        
        const registeredAddress = {
          address_id: userAddress.address_id || 0,
          name: '',
          contact_number: '',
          street: userAddress.street || '',
          barangay: userAddress.barangay || '',
          city: userAddress.city || '',
          region: userAddress.region || userAddress.province || '',
          zip_code: userAddress.zip_code || '',
          latitude: userAddress.latitude || null,
          longitude: userAddress.longitude || null,
          is_default: true, // Registered address is always default
          full_address: formattedAddress,
          coordinates: formattedMap,
        };
        
        // Update addresses list with registered address
        setAllAddresses(prev => {
          // Remove old registered address if exists
          const filtered = prev.filter(addr => !(addr.address_id === registeredAddress.address_id && addr.address_id === 0));
          // Check if registered address already exists
          const hasRegistered = filtered.some(addr => addr.address_id === registeredAddress.address_id);
          if (!hasRegistered) {
            return [registeredAddress, ...filtered];
          }
          return filtered;
        });
      }
    } catch (error) {
      console.log('AddressManagement: Error fetching user address:', error);
    } finally {
      setLoading(false);
    }
  };

  const openMapPicker = async () => {
    try {
      setIsMapInitializing(true);
      let center = null;
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status === 'granted') {
        const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
        center = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
      }
      if (!center) center = { latitude: 14.0181, longitude: 120.7271 }; // Default to Tuy, Batangas
      setPickedCoords(center);
      setMapRegion({ latitude: center.latitude, longitude: center.longitude, latitudeDelta: 0.01, longitudeDelta: 0.01 });
      setMapPickerVisible(true);
    } catch (e) {
      Alert.alert('Error', 'Unable to open map picker.');
    } finally {
      setIsMapInitializing(false);
    }
  };

  const extractFromRN = (r) => ({
    street: r.street || '',
    city: r.city || r.subregion || r.district || '',
    province: r.region || '',
    zip_code: r.postalCode || '',
    barangay: r.subregion || r.district || '',
  });

  const extractFromOSM = (data) => {
    const a = data?.address || {};
    return {
      street: a.road || a.suburb || a.village || '',
      city: a.city || a.town || a.municipality || a.county || '',
      province: a.state || a.region || a.province || '',
      zip_code: a.postcode || '',
      barangay: a.suburb || a.village || '',
    };
  };

  const handleUseCurrentLocation = async () => {
    setIsGettingLocation(true);
    
    try {
      // Check if location services are enabled
      let locationEnabled = await Location.hasServicesEnabledAsync();
      if (!locationEnabled) {
        setIsGettingLocation(false);
        Alert.alert(
          'Location Services Disabled', 
          'Please enable location services in your device settings to use this feature.'
        );
        return;
      }

      // Request location permissions
      let { status } = await Location.requestForegroundPermissionsAsync();
      
      if (status !== 'granted') {
        setIsGettingLocation(false);
        Alert.alert(
          'Permission Denied', 
          'Location permission is required to use your current location. Please enable location services in your device settings.'
        );
        return;
      }

      // Get current position
      let location = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.High,
        timeout: 10000,
        maximumAge: 60000
      });

      const { latitude, longitude } = location.coords;
      
      // Try to get readable address from coordinates
      let parts = { street: '', city: '', province: '', zip_code: '', barangay: '' };
      
      // First try: React Native's built-in reverse geocoding
      try {
        const rev = await Location.reverseGeocodeAsync({ latitude, longitude });
        if (rev && rev.length > 0) {
          parts = extractFromRN(rev[0]);
          // Extract barangay from subregion or district
          parts.barangay = rev[0].subregion || rev[0].district || parts.barangay;
          
          if (!parts.zip_code) {
            try {
              const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1&accept-language=en`);
              const data = await res.json();
              const o = extractFromOSM(data);
              parts = { ...parts, ...Object.fromEntries(Object.entries(o).filter(([k,v]) => v)) };
            } catch {}
          }
        } else {
          try {
            const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1&accept-language=en`);
            const data = await res.json();
            parts = extractFromOSM(data);
          } catch {}
        }
      } catch (rnError) {
        console.log('React Native geocoding failed:', rnError);
        // Try OpenStreetMap fallback
        try {
          const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1&accept-language=en`);
          const data = await res.json();
          parts = extractFromOSM(data);
        } catch {}
      }
      
      // Final fallback for postcode if still missing
      if (!parts.zip_code) {
        try {
          const bdc = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=en`);
          const bdcData = await bdc.json();
          parts.zip_code = bdcData.postcode || bdcData.postcodeLocality || parts.zip_code;
        } catch {}
      }

      // Update new address form with extracted data and coordinates
      setPickedCoords({ latitude, longitude });
      setNewAddress(prev => ({
        ...prev,
        street: parts.street || prev.street,
        barangay: parts.barangay || prev.barangay,
      }));
      
      if (parts.zip_code) {
        setZipOverride(parts.zip_code);
      }

      setIsGettingLocation(false);
      
      Alert.alert(
        'Location Set Successfully!', 
        `Your current location has been set.\n\nStreet: ${parts.street || 'Not available'}\nBarangay: ${parts.barangay || 'Not available'}\n\nCoordinates: ${latitude.toFixed(6)}, ${longitude.toFixed(6)}`
      );
    } catch (error) {
      console.log('Location error:', error);
      setIsGettingLocation(false);
      
      let errorMessage = 'Unable to get your current location. Please try again.';
      
      if (error.code === 'LOCATION_UNAVAILABLE') {
        errorMessage = 'Location information is unavailable. Please check your GPS settings.';
      } else if (error.code === 'TIMEOUT') {
        errorMessage = 'Location request timed out. Please try again.';
      }
      
      Alert.alert('Location Error', errorMessage);
    }
  };

  const confirmMapPick = async () => {
    if (!pickedCoords) { setMapPickerVisible(false); return; }
    const { latitude, longitude } = pickedCoords;
    let parts = { street: '', city: '', province: '', zip_code: '', barangay: '' };
    try {
      const rev = await Location.reverseGeocodeAsync({ latitude, longitude });
      if (rev && rev.length > 0) {
        parts = extractFromRN(rev[0]);
        if (!parts.zip_code) {
          try {
            const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1&accept-language=en`);
            const data = await res.json();
            const o = extractFromOSM(data);
            parts = { ...parts, ...Object.fromEntries(Object.entries(o).filter(([k,v]) => v)) };
          } catch {}
        }
      } else {
        try {
          const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1&accept-language=en`);
          const data = await res.json();
          parts = extractFromOSM(data);
        } catch {}
      }
      if (!parts.zip_code) {
        try {
          const bdc = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=en`);
          const bdcData = await bdc.json();
          parts.zip_code = bdcData.postcode || bdcData.postcodeLocality || parts.zip_code;
        } catch {}
      }
    } catch {}

    if (showMapPickerForEdit && editingAddress) {
      // Update editing address with new coordinates
      setEditingCoords({ latitude, longitude });
      setEditingAddress(prev => ({
        ...prev,
        street: parts.street || prev.street,
        barangay: parts.barangay || prev.barangay,
        latitude: latitude,
        longitude: longitude,
      }));
      setMapPickerVisible(false);
      setShowMapPickerForEdit(false);
      Alert.alert('Location Updated', 'Location coordinates have been updated. Click "Save Changes" to save.');
    } else {
      // Update new address form with extracted data
      setNewAddress(prev => ({
        ...prev,
        street: parts.street || prev.street,
        barangay: parts.barangay || prev.barangay,
      }));

      setMapPickerVisible(false);
      Alert.alert('Location Selected', 'Address details have been filled. Please complete the form and submit.');
    }
  };

  const handleAddAddress = async () => {
    if (!newAddress.street || !newAddress.barangay) {
      Alert.alert('Missing Information', 'Please fill in street and barangay fields.');
      return;
    }

    if (!pickedCoords) {
      Alert.alert('Location Required', 'Please select a location on the map.');
      return;
    }

    try {
      const response = await fetch(`${API_BASE_URL}/add_consumer_address.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          consumer_id,
          name: newAddress.name,
          contact_number: newAddress.contact_number,
          street: newAddress.street,
          barangay: newAddress.barangay,
          city: 'Tuy',
          region: 'Batangas',
          zip_code: zipOverride || '4212',
          latitude: pickedCoords.latitude,
          longitude: pickedCoords.longitude,
          is_default: newAddress.is_default ? 1 : 0,
        })
      });

      const text = await response.text();
      let json;
      try { json = text ? JSON.parse(text) : {}; } catch { json = { success: false, error: 'Invalid JSON' } }
      
      if (json.success) {
        Alert.alert('Success', 'Address added successfully!');
        setNewAddress({ name: '', contact_number: '', street: '', barangay: '', is_default: false });
        setPickedCoords(null);
        setZipOverride('');
        // Refresh addresses
        setAllAddresses([]);
        fetchAllAddressesFromDB().then(() => {
          loadSavedAddresses().then(() => {
            fetchUserAddress();
          });
        });
      } else {
        Alert.alert('Error', json.error || 'Failed to add address');
      }
    } catch (e) {
      Alert.alert('Network Error', 'Could not add address');
    }
  };

  const handleSetDefault = async (address_id) => {
    // Validate address_id
    if (!address_id || address_id === 0) {
      Alert.alert('Error', 'Cannot set default: Invalid address ID. This address may need to be saved to the database first.');
      return;
    }

    try {
      // First, unset all defaults
      const response = await fetch(`${API_BASE_URL}/set_default_address.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          consumer_id,
          address_id: parseInt(address_id), // Ensure it's an integer
        })
      });

      const text = await response.text();
      let json;
      try { 
        json = text ? JSON.parse(text) : { success: false, error: 'Empty response' };
      } catch (parseError) { 
        console.error('Parse error:', parseError, 'Response:', text.substring(0, 200));
        json = { success: false, error: 'Invalid JSON response' };
      }
      
      if (json.success) {
        Alert.alert('Success', 'Default address updated!');
        // Refresh addresses
        setAllAddresses([]);
        setLoading(true);
        fetchAllAddressesFromDB().then(() => {
          loadSavedAddresses().then(() => {
            fetchUserAddress();
          });
        });
      } else {
        Alert.alert('Error', json.error || json.message || 'Failed to update default address');
        console.error('Set default error:', json);
      }
    } catch (e) {
      console.error('Network error setting default:', e);
      Alert.alert('Network Error', 'Could not update default address. Please check your connection.');
    }
  };

  const handleUpdateAddress = async () => {
    if (!editingAddress || !selectedAddressDetails) return;
    
    if (!editingAddress.street || !editingAddress.barangay) {
      Alert.alert('Missing Information', 'Please fill in street and barangay fields.');
      return;
    }

    // Use editingCoords if available, otherwise use editingAddress coordinates
    const latitude = editingCoords?.latitude || editingAddress.latitude || null;
    const longitude = editingCoords?.longitude || editingAddress.longitude || null;

    try {
      const response = await fetch(`${API_BASE_URL}/update_consumer_address_by_id.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          consumer_id,
          address_id: editingAddress.address_id,
          name: editingAddress.name || '',
          contact_number: editingAddress.contact_number || '',
          street: editingAddress.street,
          barangay: editingAddress.barangay,
          city: editingAddress.city || 'Tuy',
          region: editingAddress.region || 'Batangas',
          zip_code: editingAddress.zip_code || '4212',
          latitude: latitude,
          longitude: longitude,
          is_default: editingAddress.is_default ? 1 : 0,
        })
      });

      const text = await response.text();
      let json;
      try { json = text ? JSON.parse(text) : {}; } catch { json = { success: false, error: 'Invalid JSON' } }
      
      if (json.success) {
        Alert.alert('Success', 'Address updated successfully!');
        setShowAddressDetailsModal(false);
        setSelectedAddressDetails(null);
        setEditingAddress(null);
        setEditingCoords(null);
        setShowMapPickerForEdit(false);
        // Refresh addresses
        setAllAddresses([]);
        fetchAllAddressesFromDB().then(() => {
          loadSavedAddresses().then(() => {
            fetchUserAddress();
          });
        });
      } else {
        Alert.alert('Error', json.error || 'Failed to update address');
      }
    } catch (e) {
      Alert.alert('Network Error', 'Could not update address');
    }
  };

  const handleDeleteAddress = async (address_id) => {
    // Show confirmation dialog
    Alert.alert(
      'Delete Address',
      'Are you sure you want to delete this address? This action cannot be undone.',
      [
        {
          text: 'Cancel',
          style: 'cancel'
        },
        {
          text: 'Delete',
          style: 'destructive',
          onPress: async () => {
            try {
              const response = await fetch(`${API_BASE_URL}/delete_consumer_address.php`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  consumer_id,
                  address_id,
                })
              });

              const text = await response.text();
              let json;
              try { json = text ? JSON.parse(text) : {}; } catch { json = { success: false, error: 'Invalid JSON' } }
              
              if (json.success) {
                Alert.alert('Success', 'Address deleted successfully!');
                // Refresh addresses
                setAllAddresses([]);
                fetchAllAddressesFromDB().then(() => {
                  loadSavedAddresses().then(() => {
                    fetchUserAddress();
                  });
                });
              } else {
                Alert.alert('Error', json.error || 'Failed to delete address');
              }
            } catch (e) {
              Alert.alert('Network Error', 'Could not delete address');
            }
          }
        }
      ]
    );
  };

  if (!consumer_id) {
    return (
      <View style={styles.container}>
        <View style={styles.header}>
          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Ionicons name="arrow-back" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>My Addresses</Text>
          <View style={{ width: 24 }} />
        </View>
        <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
          <Text style={{ color: '#666', fontSize: 16 }}>User session not found</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>My Addresses</Text>
        <View style={{ width: 24 }} />
      </View>

      <ScrollView style={styles.content}>
        {loading ? (
          <ActivityIndicator size="large" color="#3578C9" style={{ padding: 40 }} />
        ) : allAddresses.length === 0 ? (
          <View style={styles.emptyContainer}>
            <Ionicons name="location-outline" size={64} color="#ccc" />
            <Text style={styles.emptyText}>No saved addresses yet.</Text>
            <Text style={styles.emptySubtext}>Add a new address below to get started.</Text>
          </View>
        ) : (
          allAddresses.map((address) => (
            <TouchableOpacity
              key={address.address_id} 
              style={[
                styles.addressItem,
                address.is_default && styles.defaultAddressItem
              ]}
              onPress={() => {
                setSelectedAddressDetails(address);
                setEditingAddress({ ...address });
                // Initialize editingCoords properly
                let coords = null;
                if (address.latitude != null && address.longitude != null) {
                  const lat = typeof address.latitude === 'number' ? address.latitude : parseFloat(address.latitude);
                  const lng = typeof address.longitude === 'number' ? address.longitude : parseFloat(address.longitude);
                  if (!isNaN(lat) && !isNaN(lng)) {
                    coords = { latitude: lat, longitude: lng };
                  }
                } else if (address.coordinates) {
                  // Parse coordinates from string
                  const coordParts = address.coordinates.split(',').map(s => parseFloat(s.trim()));
                  if (coordParts.length === 2 && !isNaN(coordParts[0]) && !isNaN(coordParts[1])) {
                    coords = { latitude: coordParts[0], longitude: coordParts[1] };
                  }
                }
                setEditingCoords(coords);
                setShowAddressDetailsModal(true);
              }}
              activeOpacity={0.7}
            >
              <View style={{ flex: 1 }}>
                {address.is_default && (
                  <View style={styles.defaultBadge}>
                    <Text style={styles.defaultBadgeText}>Default</Text>
                  </View>
                )}
                <Text style={styles.addressText}>{address.full_address || 'No address'}</Text>
                {address.street && (
                  <Text style={styles.addressDetailText}>Street: {address.street}</Text>
                )}
                {address.barangay && (
                  <Text style={styles.addressDetailText}>Barangay: {address.barangay}</Text>
                )}
                {address.name && (
                  <Text style={styles.addressDetailText}>Name: {address.name}</Text>
                )}
                {address.contact_number && (
                  <Text style={styles.addressDetailText}>Contact: {address.contact_number}</Text>
                )}
                {address.coordinates && (
                  <Text style={styles.coordinatesText}>{address.coordinates}</Text>
                )}
              </View>
              <Ionicons name="chevron-forward" size={20} color="#999" style={{ marginLeft: 8 }} />
            </TouchableOpacity>
          ))
        )}

        {/* Add New Address Form */}
        <View style={styles.addAddressCard}>
          <Text style={styles.sectionTitle}>Add New Address</Text>
          
          <Text style={styles.label}>Full Name</Text>
          <TextInput
            style={styles.input}
            placeholder="Full Name"
            value={newAddress.name}
            onChangeText={(text) => setNewAddress({ ...newAddress, name: text })}
          />
          
          <Text style={styles.label}>Contact Number</Text>
          <TextInput
            style={styles.input}
            placeholder="Contact Number"
            value={newAddress.contact_number}
            onChangeText={(text) => setNewAddress({ ...newAddress, contact_number: text })}
            keyboardType="phone-pad"
          />
          
          <Text style={styles.label}>Street and House Number</Text>
          <TextInput
            style={styles.input}
            placeholder="Street and House Number"
            value={newAddress.street}
            onChangeText={(text) => setNewAddress({ ...newAddress, street: text })}
          />
          
          <Text style={styles.label}>Barangay</Text>
          <TextInput
            style={styles.input}
            placeholder="Barangay"
            value={newAddress.barangay}
            onChangeText={(text) => setNewAddress({ ...newAddress, barangay: text })}
          />
          
          <TouchableOpacity style={styles.mapButton} onPress={openMapPicker}>
            <Ionicons name="location" size={20} color="#3578C9" />
            <Text style={styles.mapButtonText}>Pick Location on Map</Text>
          </TouchableOpacity>
          
          <TouchableOpacity 
            style={[styles.mapButton, styles.useCurrentLocationButton]} 
            onPress={handleUseCurrentLocation}
            disabled={isGettingLocation}
          >
            {isGettingLocation ? (
              <ActivityIndicator size="small" color="#3578C9" />
            ) : (
              <Ionicons name="navigate" size={20} color="#3578C9" />
            )}
            <Text style={styles.mapButtonText}>
              {isGettingLocation ? 'Getting location...' : 'Use Current Location'}
            </Text>
          </TouchableOpacity>
          
          {pickedCoords && (
            <Text style={styles.coordinatesText}>
              Location: {pickedCoords.latitude.toFixed(6)}, {pickedCoords.longitude.toFixed(6)}
            </Text>
          )}
          
          <Text style={styles.label}>ZIP Code (Optional)</Text>
          <TextInput
            style={styles.input}
            placeholder="ZIP Code"
            value={zipOverride}
            onChangeText={setZipOverride}
            keyboardType="number-pad"
          />
          
          <TouchableOpacity 
            style={styles.submitButton}
            onPress={handleAddAddress}
          >
            <Text style={styles.submitButtonText}>Add Address</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>

      {/* Address Details Modal */}
      <Modal
        visible={showAddressDetailsModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => {
          setShowAddressDetailsModal(false);
          setSelectedAddressDetails(null);
          setEditingAddress(null);
        }}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.detailsModalContent}>
            <View style={styles.detailsModalHeader}>
              <Text style={styles.detailsModalTitle}>Address Details</Text>
              <TouchableOpacity onPress={() => {
                setShowAddressDetailsModal(false);
                setSelectedAddressDetails(null);
                setEditingAddress(null);
              }}>
                <Ionicons name="close" size={24} color="#666" />
              </TouchableOpacity>
            </View>
            
            <ScrollView style={styles.detailsScrollView}>
              {selectedAddressDetails && (
                <>
                  {selectedAddressDetails.is_default && (
                    <View style={styles.defaultBadge}>
                      <Text style={styles.defaultBadgeText}>Default Address</Text>
                    </View>
                  )}
                  
                  <View style={styles.detailSection}>
                    <Text style={styles.detailLabel}>Full Address</Text>
                    <Text style={styles.detailValue}>{selectedAddressDetails.full_address || 'No address'}</Text>
                  </View>
                  
                  {editingAddress && (
                    <>
                      <View style={styles.detailSection}>
                        <Text style={styles.detailLabel}>Full Name</Text>
                        <TextInput
                          style={styles.detailInput}
                          value={editingAddress.name || ''}
                          onChangeText={(text) => setEditingAddress({ ...editingAddress, name: text })}
                          placeholder="Full Name"
                        />
                      </View>
                      
                      <View style={styles.detailSection}>
                        <Text style={styles.detailLabel}>Contact Number</Text>
                        <TextInput
                          style={styles.detailInput}
                          value={editingAddress.contact_number || ''}
                          onChangeText={(text) => setEditingAddress({ ...editingAddress, contact_number: text })}
                          placeholder="Contact Number"
                          keyboardType="phone-pad"
                        />
                      </View>
                      
                      <View style={styles.detailSection}>
                        <Text style={styles.detailLabel}>Street</Text>
                        <TextInput
                          style={styles.detailInput}
                          value={editingAddress.street || ''}
                          onChangeText={(text) => setEditingAddress({ ...editingAddress, street: text })}
                          placeholder="Street and House Number"
                        />
                      </View>
                      
                      <View style={styles.detailSection}>
                        <Text style={styles.detailLabel}>Barangay</Text>
                        <TextInput
                          style={styles.detailInput}
                          value={editingAddress.barangay || ''}
                          onChangeText={(text) => setEditingAddress({ ...editingAddress, barangay: text })}
                          placeholder="Barangay"
                        />
                      </View>
                      
                      <View style={styles.detailSection}>
                        <Text style={styles.detailLabel}>City</Text>
                        <Text style={styles.detailValue}>{editingAddress.city || 'Tuy'}</Text>
                      </View>
                      
                      <View style={styles.detailSection}>
                        <Text style={styles.detailLabel}>Region</Text>
                        <Text style={styles.detailValue}>{editingAddress.region || 'Batangas'}</Text>
                      </View>
                      
                      <View style={styles.detailSection}>
                        <Text style={styles.detailLabel}>ZIP Code</Text>
                        <Text style={styles.detailValue}>{editingAddress.zip_code || '4212'}</Text>
                      </View>
                      
                      <View style={styles.detailSection}>
                        <Text style={styles.detailLabel}>Location Coordinates</Text>
                        {editingCoords && editingCoords.latitude != null && editingCoords.longitude != null ? (
                          <View>
                            <Text style={styles.detailValue}>
                              {typeof editingCoords.latitude === 'number' ? editingCoords.latitude.toFixed(6) : editingCoords.latitude}, {typeof editingCoords.longitude === 'number' ? editingCoords.longitude.toFixed(6) : editingCoords.longitude}
                            </Text>
                            <TouchableOpacity 
                              style={styles.updateLocationButton}
                              onPress={() => {
                                setMapPickerVisible(true);
                                setShowMapPickerForEdit(true);
                                if (editingCoords) {
                                  setPickedCoords(editingCoords);
                                  setMapRegion({
                                    latitude: editingCoords.latitude,
                                    longitude: editingCoords.longitude,
                                    latitudeDelta: 0.01,
                                    longitudeDelta: 0.01
                                  });
                                }
                              }}
                            >
                              <Ionicons name="location" size={18} color="#3578C9" />
                              <Text style={styles.updateLocationButtonText}>Update Location on Map</Text>
                            </TouchableOpacity>
                          </View>
                        ) : (
                          <View>
                            <Text style={[styles.detailValue, { color: '#999', fontStyle: 'italic' }]}>
                              No coordinates set
                            </Text>
                            <TouchableOpacity 
                              style={styles.updateLocationButton}
                              onPress={() => {
                                setMapPickerVisible(true);
                                setShowMapPickerForEdit(true);
                                // Use current location or default
                                openMapPicker();
                              }}
                            >
                              <Ionicons name="location" size={18} color="#3578C9" />
                              <Text style={styles.updateLocationButtonText}>Set Location on Map</Text>
                            </TouchableOpacity>
                          </View>
                        )}
                      </View>
                    </>
                  )}
                </>
              )}
            </ScrollView>
            
            <View style={styles.detailsModalActions}>
              {!selectedAddressDetails?.is_default && selectedAddressDetails?.address_id && selectedAddressDetails.address_id > 0 && (
                <TouchableOpacity 
                  style={styles.setDefaultButtonLarge}
                  onPress={async () => {
                    if (selectedAddressDetails && selectedAddressDetails.address_id) {
                      await handleSetDefault(selectedAddressDetails.address_id);
                      // Close modal after a short delay to show success message
                      setTimeout(() => {
                        setShowAddressDetailsModal(false);
                        setSelectedAddressDetails(null);
                        setEditingAddress(null);
                        setEditingCoords(null);
                      }, 500);
                    }
                  }}
                >
                  <Ionicons name="star" size={18} color="#fff" />
                  <Text style={styles.setDefaultButtonTextLarge}>Set as Default</Text>
                </TouchableOpacity>
              )}
              {(!selectedAddressDetails?.address_id || selectedAddressDetails.address_id === 0 || selectedAddressDetails?.isFromAsyncStorage) && !selectedAddressDetails?.is_default && (
                <View style={styles.infoBox}>
                  <Text style={styles.infoText}>
                    {selectedAddressDetails?.isFromAsyncStorage 
                      ? 'This address is not saved in the database. Please save it first before setting as default.'
                      : 'This address cannot be set as default. Please ensure it has a valid address ID.'}
                  </Text>
                </View>
              )}
              
              <TouchableOpacity 
                style={styles.submitButtonLarge}
                onPress={handleUpdateAddress}
              >
                <Ionicons name="checkmark" size={18} color="#fff" />
                <Text style={styles.submitButtonTextLarge}>Save Changes</Text>
              </TouchableOpacity>
              
              <TouchableOpacity 
                style={styles.deleteButtonLarge}
                onPress={() => {
                  if (selectedAddressDetails) {
                    setShowAddressDetailsModal(false);
                    handleDeleteAddress(selectedAddressDetails.address_id);
                    setSelectedAddressDetails(null);
                    setEditingAddress(null);
                  }
                }}
              >
                <Ionicons name="trash-outline" size={18} color="#fff" />
                <Text style={styles.deleteButtonTextLarge}>Delete</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Map Picker Modal */}
      <Modal
        visible={mapPickerVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setMapPickerVisible(false)}
      >
        <View style={styles.mapModalOverlay}>
          <View style={styles.mapModalCard}>
            <View style={styles.mapHeader}>
              <Text style={styles.mapHeaderTitle}>Select Location</Text>
              <TouchableOpacity onPress={() => setMapPickerVisible(false)}>
                <Ionicons name="close" size={22} color="#666" />
              </TouchableOpacity>
            </View>
            {isMapInitializing || !mapRegion ? (
              <View style={{ height: 320, alignItems: 'center', justifyContent: 'center' }}>
                <ActivityIndicator size="large" color="#3578C9" />
              </View>
            ) : (
              <MapView
                style={{ height: 320, width: '100%', borderTopLeftRadius: 12, borderTopRightRadius: 12 }}
                initialRegion={mapRegion}
                onRegionChangeComplete={(r) => setMapRegion(r)}
              >
                {pickedCoords && (
                  <Marker
                    draggable
                    coordinate={pickedCoords}
                    onDragEnd={(e) => setPickedCoords(e.nativeEvent.coordinate)}
                  />
                )}
              </MapView>
            )}
            <View style={styles.mapButtonsRow}>
              <TouchableOpacity style={[styles.mapButtonModal, styles.mapButtonCancel]} onPress={() => setMapPickerVisible(false)}>
                <Text style={styles.mapButtonCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.mapButtonModal, styles.mapButtonConfirm]} onPress={confirmMapPick}>
                <Text style={styles.mapButtonConfirmText}>Use This Location</Text>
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#3578C9',
    paddingTop: 50,
    paddingBottom: 20,
    paddingHorizontal: 16,
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#fff',
  },
  content: {
    flex: 1,
    padding: 16,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: 40,
  },
  emptyText: {
    fontSize: 18,
    color: '#666',
    marginTop: 16,
    marginBottom: 8,
  },
  emptySubtext: {
    fontSize: 14,
    color: '#999',
    textAlign: 'center',
  },
  addressItem: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#e0e0e0',
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  defaultAddressItem: {
    backgroundColor: '#f0f9ff',
    borderColor: '#3578C9',
    borderWidth: 2,
  },
  defaultBadge: {
    backgroundColor: '#4CAF50',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    alignSelf: 'flex-start',
    marginBottom: 8,
  },
  defaultBadgeText: {
    color: '#fff',
    fontSize: 11,
    fontWeight: 'bold',
  },
  addressText: {
    fontSize: 16,
    color: '#222',
    fontWeight: '500',
    marginBottom: 6,
  },
  addressDetailText: {
    fontSize: 13,
    color: '#666',
    marginBottom: 3,
  },
  coordinatesText: {
    fontSize: 12,
    color: '#999',
    marginTop: 4,
    fontStyle: 'italic',
  },
  addressActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginLeft: 12,
  },
  setDefaultButton: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#3578C9',
    borderRadius: 8,
  },
  setDefaultButtonText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  deleteButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#dc3545',
    borderRadius: 8,
    gap: 4,
  },
  deleteButtonText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '600',
  },
  addAddressCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginTop: 8,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#3578C9',
    marginBottom: 16,
  },
  label: {
    fontSize: 14,
    color: '#666',
    marginTop: 12,
    marginBottom: 6,
  },
  input: {
    backgroundColor: '#f7f7f7',
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    fontSize: 16,
    marginBottom: 10,
    color: '#222',
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  mapButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f0f7ff',
    borderRadius: 8,
    padding: 12,
    marginTop: 8,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#3578C9',
  },
  mapButtonText: {
    color: '#3578C9',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
  },
  useCurrentLocationButton: {
    marginTop: 8,
  },
  submitButton: {
    backgroundColor: '#3578C9',
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 16,
  },
  submitButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  mapModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 12,
  },
  mapModalCard: {
    width: '96%',
    maxWidth: 520,
    backgroundColor: '#fff',
    borderRadius: 12,
    overflow: 'hidden',
  },
  mapHeader: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  mapHeaderTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#3578C9',
  },
  mapButtonsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    padding: 12,
  },
  mapButtonModal: {
    paddingVertical: 12,
    paddingHorizontal: 18,
    borderRadius: 25,
  },
  mapButtonCancel: {
    backgroundColor: '#eee',
    marginRight: 8,
  },
  mapButtonCancelText: {
    color: '#333',
    fontWeight: '600',
  },
  mapButtonConfirm: {
    backgroundColor: '#3578C9',
  },
  mapButtonConfirmText: {
    color: '#fff',
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  detailsModalContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '90%',
    paddingBottom: 20,
  },
  detailsModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
  },
  detailsModalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#222',
  },
  detailsScrollView: {
    maxHeight: 400,
    padding: 20,
  },
  detailSection: {
    marginBottom: 20,
  },
  detailLabel: {
    fontSize: 14,
    color: '#666',
    fontWeight: '500',
    marginBottom: 8,
  },
  detailValue: {
    fontSize: 16,
    color: '#222',
    paddingVertical: 10,
    paddingHorizontal: 14,
    backgroundColor: '#f7f7f7',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  detailInput: {
    fontSize: 16,
    color: '#222',
    paddingVertical: 10,
    paddingHorizontal: 14,
    backgroundColor: '#fff',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#3578C9',
  },
  detailsModalActions: {
    padding: 20,
    borderTopWidth: 1,
    borderTopColor: '#e0e0e0',
    gap: 10,
  },
  setDefaultButtonLarge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#3578C9',
    borderRadius: 8,
    paddingVertical: 14,
    gap: 8,
  },
  setDefaultButtonTextLarge: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  submitButtonLarge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#4CAF50',
    borderRadius: 8,
    paddingVertical: 14,
    gap: 8,
  },
  submitButtonTextLarge: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  deleteButtonLarge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#dc3545',
    borderRadius: 8,
    paddingVertical: 14,
    gap: 8,
  },
  deleteButtonTextLarge: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  infoBox: {
    backgroundColor: '#fff3cd',
    borderRadius: 8,
    padding: 12,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: '#ffc107',
  },
  infoText: {
    fontSize: 13,
    color: '#856404',
    textAlign: 'center',
  },
  updateLocationButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f0f7ff',
    borderRadius: 8,
    padding: 12,
    marginTop: 10,
    borderWidth: 1,
    borderColor: '#3578C9',
    gap: 8,
  },
  updateLocationButtonText: {
    color: '#3578C9',
    fontSize: 14,
    fontWeight: '600',
  },
});

