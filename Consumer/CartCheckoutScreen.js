import React, { useState, useEffect, useContext, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, Image, ScrollView, Modal, ActivityIndicator, Alert, TextInput, Platform } from 'react-native';
import ConsumerNavBar from './ConsumerNavBar';
import { useNavigation } from '@react-navigation/native';
import { FontAwesome5, AntDesign } from '@expo/vector-icons';
import { CartContext } from './CartContext';
import * as Location from 'expo-location';
import { API_BASE_URL } from '../config/api';
import MapView, { Marker, UrlTile } from 'react-native-maps';
import AsyncStorage from '@react-native-async-storage/async-storage';

// Import DateTimePicker
import DateTimePicker from '@react-native-community/datetimepicker';

export default function CartCheckoutScreen({ route }) {
  const navigation = useNavigation();
  const [search, setSearch] = useState('');
  const { cartItems, clearCart } = useContext(CartContext);
  const { user, singleItem, onOrderPlaced } = route.params || {};
  const itemsToCheckout = singleItem ? [singleItem] : cartItems;
  const [modalVisible, setModalVisible] = useState(false);
  const [addressModalVisible, setAddressModalVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  
  // Rapid-click protection
  const isMountedRef = useRef(true);
  const orderLockRef = useRef(false);
  const fetchLockRef = useRef(false);
  const lastActionTimeRef = useRef(0);
  
  // Address state management
  const [selectedAddress, setSelectedAddress] = useState(null);
  const [addresses, setAddresses] = useState([]);
  const [showAddAddress, setShowAddAddress] = useState(false);
  const [newAddress, setNewAddress] = useState({ 
    name: '', 
    phone: '', 
    street: '', 
    barangay: '',
    map: '',
    isDefault: false,
    label: null // 'home' or 'work'
  });
  const [isGettingLocation, setIsGettingLocation] = useState(false);

  // Map picker state
  const [mapPickerVisible, setMapPickerVisible] = useState(false);
  const [mapRegion, setMapRegion] = useState(null);
  const [pickedCoords, setPickedCoords] = useState(null);
  const [isMapInitializing, setIsMapInitializing] = useState(false);

  // Scheduled order state
  const [isScheduled, setIsScheduled] = useState(false);
  const [scheduledDate, setScheduledDate] = useState('');
  const [scheduledTime, setScheduledTime] = useState('');
  const [recurrenceType, setRecurrenceType] = useState('none');
  const [showScheduleOptions, setShowScheduleOptions] = useState(false);
  const [scheduleModalVisible, setScheduleModalVisible] = useState(false);
  
  // Date/Time picker state
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [showTimePicker, setShowTimePicker] = useState(false);
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [selectedTime, setSelectedTime] = useState(new Date());

  // Cleanup on unmount
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      orderLockRef.current = false;
      fetchLockRef.current = false;
    };
  }, []);

  // Load addresses from address table (only once when user is set)
  useEffect(() => {
    if (user?.consumer_id) {
      // Fetch all addresses from database only (no AsyncStorage, no registered address)
      fetchAllAddressesFromDB();
    }
    // Only run when user.consumer_id changes, not on every render
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user?.consumer_id]);

  // Fetch all addresses from database
  const fetchAllAddressesFromDB = async () => {
    if (!isMountedRef.current || fetchLockRef.current) return;
    
    fetchLockRef.current = true;
    try {
      if (user?.consumer_id) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 10000);
        
        const response = await fetch(`${API_BASE_URL}/get_all_consumer_addresses.php?consumer_id=${user.consumer_id}`, {
          signal: controller.signal
        });
        clearTimeout(timeoutId);
        
        if (controller.signal.aborted || !isMountedRef.current) return;
        
        const text = await response.text();
        let data;
        try {
          data = JSON.parse(text);
        } catch (e) {
          console.error('CartCheckout: Invalid JSON response for addresses:', text.substring(0, 200));
          return;
        }
        
        if (data.success && data.addresses && data.addresses.length > 0 && isMountedRef.current) {
          // Convert database addresses to the format expected by the checkout screen
          const dbAddresses = data.addresses.map((addr) => ({
            id: addr.address_id, // Use address_id as the ID
            address: addr.full_address || `${addr.street || ''}, ${addr.barangay || ''}, ${addr.city || ''}, ${addr.region || ''} ${addr.zip_code || ''}`.trim(),
            map: addr.coordinates || (addr.latitude && addr.longitude ? `${addr.latitude}, ${addr.longitude}` : ''),
            isRegistered: addr.is_default === true,
            address_id: addr.address_id, // Store address_id for referencing
            name: addr.name || '',
            contact_number: addr.contact_number || '',
            street: addr.street || '',
            barangay: addr.barangay || '',
            city: addr.city || '',
            region: addr.region || '',
            zip_code: addr.zip_code || '',
            latitude: addr.latitude || null,
            longitude: addr.longitude || null,
          }));
          
          // Replace all addresses with database addresses only (no AsyncStorage, no registered address)
          setAddresses(dbAddresses);
          
          // Set or update selected address
          setSelectedAddress(current => {
            // If current selected address exists in database addresses, update it with fresh data
            if (current && current.address_id) {
              const updatedAddr = dbAddresses.find(a => a.address_id === current.address_id);
              if (updatedAddr) {
                saveSelectedAddress(updatedAddr);
                return updatedAddr;
    }
            }
            
            // If no current address or current address not found, set default
            if (!current && dbAddresses.length > 0) {
              const defaultAddr = dbAddresses.find(a => a.isRegistered) || dbAddresses[0];
              saveSelectedAddress(defaultAddr);
              return defaultAddr;
            }
            
            return current;
          });
        } else {
          // No addresses in database, clear the list
          setAddresses([]);
        }
      }
    } catch (error) {
      if (error.name === 'AbortError') return;
      console.error('CartCheckout: Error fetching addresses from database:', error);
    } finally {
      fetchLockRef.current = false;
    }
  };

  // Save selected address to AsyncStorage (for session persistence only)
  const saveSelectedAddress = async (address) => {
    try {
      if (user?.consumer_id) {
        if (address) {
          await AsyncStorage.setItem(`selectedAddress_${user.consumer_id}`, JSON.stringify(address));
        } else {
          await AsyncStorage.removeItem(`selectedAddress_${user.consumer_id}`);
        }
      }
    } catch (error) {
      console.log('Error saving selected address:', error);
    }
  };

  const total = itemsToCheckout.reduce((sum, item) => sum + (item.price * item.quantity), 0);

  const handleConfirmAddress = () => {
    setAddressModalVisible(false);
  };

  const handleSelectAddress = (address) => {
    setSelectedAddress(address);
    saveSelectedAddress(address);
    setAddressModalVisible(false);
  };

  const parseMapStringToLatLng = (mapStr) => {
    if (!mapStr || typeof mapStr !== 'string') return null;
    // Try decimal first: "lat, lon"
    const decimalMatch = mapStr.match(/-?\d+\.?\d*\s*,\s*-?\d+\.?\d*/);
    if (decimalMatch) {
      const [lat, lon] = decimalMatch[0].split(',').map(s => parseFloat(s.trim()));
      if (!isNaN(lat) && !isNaN(lon)) return { latitude: lat, longitude: lon };
    }
    // Try degree format like 14.5995°N, 120.9842°E or 14°01'23.8"N 120°43'32.9"E
    try {
      const parts = mapStr.replace(/[\"]/g, '').replace(/\s+/g, ' ').split(/[ ,]+/);
      if (parts.length >= 2) {
        const toDecimal = (token) => {
          // Extract number and hemisphere
          const hemi = token.match(/[NSEW]/i);
          const nums = token.replace(/[NSEW]/ig, '').replace(/°/g, ' ').replace(/'/g, ' ').replace(/"/g, ' ').trim().split(/\s+/).map(Number);
          let deg = 0;
          if (nums.length === 1) deg = nums[0];
          else if (nums.length === 2) deg = nums[0] + nums[1] / 60;
          else if (nums.length >= 3) deg = nums[0] + nums[1] / 60 + nums[2] / 3600;
          if (hemi && /[SW]/i.test(hemi[0])) deg *= -1;
          return deg;
        };
        const lat = toDecimal(parts[0]);
        const lon = toDecimal(parts[1]);
        if (!isNaN(lat) && !isNaN(lon)) return { latitude: lat, longitude: lon };
      }
    } catch (_) {}
    return null;
  };

  const formatCoordsLabel = (lat, lon) => {
    // Use plain decimal degrees with higher precision for backend/storage
    return `${lat.toFixed(6)}, ${lon.toFixed(6)}`;
  };

  const extractBarangayFromRN = (rnLocation) => {
    // Try common RN fields where barangay might appear
    return rnLocation?.district || rnLocation?.subregion || rnLocation?.name || '';
  };

  const extractBarangayFromOSM = (osmData) => {
    const addr = osmData?.address || {};
    return (
      addr.barangay ||
      addr.village ||
      addr.suburb ||
      addr.neighbourhood ||
      addr.city_district ||
      addr.town ||
      ''
    );
  };

  const handleOpenMapPicker = async () => {
    try {
      setIsMapInitializing(true);
      // Prefer parsing existing selected address coords
      let center = parseMapStringToLatLng(selectedAddress?.map);
      if (!center) {
        // Fallback to current GPS (no need to keep permission if already granted earlier)
        let { status } = await Location.requestForegroundPermissionsAsync();
        if (status === 'granted') {
          const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          center = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
        }
      }
      if (!center) {
        // Default center (Manila) if all else fails
        center = { latitude: 14.5995, longitude: 120.9842 };
      }
      setPickedCoords(center);
      setMapRegion({
        latitude: center.latitude,
        longitude: center.longitude,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      });
      setMapPickerVisible(true);
    } catch (e) {
      console.log('Open map picker error:', e);
      Alert.alert('Error', 'Unable to open map picker.');
    } finally {
      setIsMapInitializing(false);
    }
  };

  const handleConfirmMapPick = async () => {
    if (!pickedCoords) {
      setMapPickerVisible(false);
      return;
    }
    const { latitude, longitude } = pickedCoords;
    let readableAddress = 'Pinned Location';
    let barangay = '';
    let zipCode = '';
    let street = '';
    let city = '';
    let province = '';
    try {
      const reverse = await Location.reverseGeocodeAsync({ latitude, longitude });
      if (reverse && reverse.length > 0) {
        const r = reverse[0];
        barangay = extractBarangayFromRN(r);
        street = r.street || street;
        city = r.city || r.subregion || r.district || city;
        province = r.region || province;
        zipCode = r.postalCode || zipCode;
        const parts = [];
        if (r.street) parts.push(r.street);
        if (barangay) parts.push(`Brgy. ${barangay}`);
        if (r.city) parts.push(r.city);
        if (r.region) parts.push(r.region);
        if (r.country) parts.push(r.country);
        if (parts.length > 0) readableAddress = parts.join(', ');
      } else {
        // Fallback to OSM
        try {
          const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1&accept-language=en`);
          const data = await res.json();
          barangay = extractBarangayFromOSM(data);
          if (data?.display_name) {
            const parts = data.display_name.split(', ');
            // Build a readable address preferring explicit barangay
            const base = parts.slice(0, Math.min(4, parts.length)).join(', ');
            readableAddress = barangay ? `Brgy. ${barangay}, ${base}` : base;
          }
          // capture granular fields
          const a = data?.address || {};
          street = street || a.road || a.suburb || a.village || '';
          city = city || a.city || a.town || a.municipality || a.county || '';
          province = province || a.state || a.region || a.province || '';
          zipCode = zipCode || a.postcode || '';
        } catch (_) {}
        // Final fallback for postcode if still missing
        if (!zipCode) {
          try {
            const bdc = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=en`);
            const bdcData = await bdc.json();
            zipCode = bdcData.postcode || bdcData.postcodeLocality || zipCode;
          } catch (_) {}
        }
      }
    } catch (err) {
      console.log('Reverse geocode error:', err);
    }


    const coordsLabel = formatCoordsLabel(latitude, longitude);
    const selectedAddr = {
      id: Date.now(),
      address: readableAddress,
      map: coordsLabel,
      barangay: barangay || '',
      street: street || '',
      city: city || '',
      region: province || '',
      province: province || '',
      latitude,
      longitude,
      isRegistered: false,
    };
    setSelectedAddress(selectedAddr);
    saveSelectedAddress(selectedAddr);

    // Don't update existing addresses - new address will be created when order is placed
    setMapPickerVisible(false);
    setAddressModalVisible(false);
    Alert.alert('Location Selected', `${readableAddress}\n\nCoordinates: ${coordsLabel}`);
  };

  const handlePickLocationForNewAddress = async () => {
    try {
      setIsMapInitializing(true);
      // Prefer parsing existing selected address coords
      let center = parseMapStringToLatLng(newAddress?.map);
      if (!center) {
        // Fallback to current GPS
        let { status } = await Location.requestForegroundPermissionsAsync();
        if (status === 'granted') {
          const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          center = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
        }
      }
      if (!center) {
        // Default center (Manila) if all else fails
        center = { latitude: 14.5995, longitude: 120.9842 };
      }
      setPickedCoords(center);
      setMapRegion({
        latitude: center.latitude,
        longitude: center.longitude,
        latitudeDelta: 0.01,
        longitudeDelta: 0.01,
      });
      setMapPickerVisible(true);
    } catch (e) {
      console.log('Open map picker error:', e);
      Alert.alert('Error', 'Unable to open map picker.');
    } finally {
      setIsMapInitializing(false);
      }
  };
  
  const handleConfirmMapPickForNewAddress = async () => {
    if (!pickedCoords) {
    setMapPickerVisible(false);
      return;
    }
    const { latitude, longitude } = pickedCoords;
    const coordsLabel = formatCoordsLabel(latitude, longitude);
    
    // Update newAddress with map coordinates (latitude and longitude only)
    setNewAddress({
      ...newAddress,
      map: coordsLabel
    });
    
    setMapPickerVisible(false);
    Alert.alert('Location Selected', `Location coordinates have been set.\n\n${coordsLabel}`);
  };

  const handleAddNewAddress = async () => {
    if (!newAddress.name.trim()) {
      Alert.alert('Error', 'Please enter your full name.');
      return;
    }
    if (!newAddress.phone.trim()) {
      Alert.alert('Error', 'Please enter your phone number.');
      return;
    }
    if (!newAddress.street.trim()) {
      Alert.alert('Error', 'Please enter street name, building, or house number.');
      return;
    }
    if (!newAddress.map.trim()) {
      Alert.alert('Error', 'Please pick a location on the map.');
      return;
    }
    
    // Parse coordinates from map string
    const coords = parseMapStringToLatLng(newAddress.map);
    if (!coords) {
      Alert.alert('Error', 'Invalid map coordinates. Please pick a location on the map.');
      return;
    }
    
    // Build readable address from components
    const addressParts = [];
    if (newAddress.street) addressParts.push(newAddress.street);
    if (newAddress.barangay) addressParts.push(newAddress.barangay);
    const readableAddress = addressParts.length > 0 ? addressParts.join(', ') : 'Selected Location';
      
      // Save to address table first
      try {
        const response = await fetch(`${API_BASE_URL}/add_consumer_address.php`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            consumer_id: user?.consumer_id,
      name: newAddress.name.trim(),
      contact_number: newAddress.phone.trim(),
      street: newAddress.street.trim(),
      barangay: newAddress.barangay.trim(),
            city: 'Tuy',
            region: 'Batangas',
            zip_code: '4212',
      latitude: coords.latitude,
      longitude: coords.longitude,
            is_default: 0, // Don't set as default when adding from checkout
          })
        });
        
        const text = await response.text();
        let json;
        try { json = text ? JSON.parse(text) : {}; } catch { json = { success: false } }
        
        if (json.success && json.address_id) {
          // Address saved successfully, refresh the address list from database
          await fetchAllAddressesFromDB();
          
          // Find and select the newly added address using the address_id returned from the database
          const response2 = await fetch(`${API_BASE_URL}/get_all_consumer_addresses.php?consumer_id=${user.consumer_id}`);
          const text2 = await response2.text();
          let data2;
          try {
            data2 = JSON.parse(text2);
            if (data2.success && data2.addresses) {
              const newAddr = data2.addresses.find(a => a.address_id === json.address_id);
              if (newAddr) {
                // Create address object with the database address_id - this will be used when placing orders
                const newAddressObj = {
                  id: newAddr.address_id,
                  address: newAddr.full_address || readableAddress,
                  map: newAddr.coordinates || newAddress.map,
                  name: newAddr.name || '',
                  contact_number: newAddr.contact_number || '',
                  street: newAddr.street || '',
                  barangay: newAddr.barangay || '',
                  city: newAddr.city || 'Tuy',
                  region: newAddr.region || 'Batangas',
                  zip_code: newAddr.zip_code || '',
                  latitude: newAddr.latitude || coords.latitude,
                  longitude: newAddr.longitude || coords.longitude,
                  isRegistered: newAddr.is_default === true,
                  address_id: newAddr.address_id, // This is the database address_id that will be used in orders
                };
      setSelectedAddress(newAddressObj);
    saveSelectedAddress(newAddressObj);
                console.log('New address selected with address_id:', newAddr.address_id);
              } else {
                console.error('Newly added address not found in address list');
              }
            }
          } catch (e) {
            console.error('Error fetching newly added address:', e);
          }
        } else {
          Alert.alert('Error', json.error || 'Failed to save address to database');
          return;
        }
      } catch (error) {
        console.error('Error saving address to database:', error);
        Alert.alert('Network Error', 'Could not save address. Please try again.');
        return;
      }
    setNewAddress({ 
      name: user?.full_name || user?.name || '', 
      phone: user?.contact_number || '',
      street: '', 
      barangay: '',
      map: '',
      isDefault: false,
      label: null
    });
      setShowAddAddress(false);
      setAddressModalVisible(false);
      Alert.alert('Success', 'New address added and saved to your address book!');
  };

  const generateCoordinatesFromAddress = (address) => {
    // Simple coordinate generation based on common Philippine locations
    // In a real app, you would use a geocoding service like Google Maps API
    const addressLower = address.toLowerCase();
    
    if (addressLower.includes('manila') || addressLower.includes('metro manila')) {
      return '14.5995°N, 120.9842°E';
    } else if (addressLower.includes('quezon') || addressLower.includes('qc')) {
      return '14.6760°N, 121.0437°E';
    } else if (addressLower.includes('makati')) {
      return '14.5547°N, 121.0244°E';
    } else if (addressLower.includes('pasig')) {
      return '14.5764°N, 121.0851°E';
    } else if (addressLower.includes('taguig')) {
      return '14.5176°N, 121.0509°E';
    } else if (addressLower.includes('paranaque')) {
      return '14.4791°N, 121.0169°E';
    } else if (addressLower.includes('las pinas')) {
      return '14.4446°N, 120.9939°E';
    } else if (addressLower.includes('muntinlupa')) {
      return '14.4136°N, 121.0369°E';
    } else if (addressLower.includes('caloocan')) {
      return '14.6548°N, 120.9843°E';
    } else if (addressLower.includes('malabon')) {
      return '14.6626°N, 120.9565°E';
    } else if (addressLower.includes('navotas')) {
      return '14.6667°N, 120.9500°E';
    } else if (addressLower.includes('valenzuela')) {
      return '14.7000°N, 120.9833°E';
    } else if (addressLower.includes('marikina')) {
      return '14.6500°N, 121.1000°E';
    } else if (addressLower.includes('san juan')) {
      return '14.6000°N, 121.0333°E';
    } else if (addressLower.includes('mandaluyong')) {
      return '14.5833°N, 121.0333°E';
    } else if (addressLower.includes('pasay')) {
      return '14.5378°N, 121.0014°E';
    } else {
      // Default coordinates for Philippines
      return '14.5995°N, 120.9842°E';
    }
  };

  const handleConfirmOrder = async () => {
    if (!isMountedRef.current || orderLockRef.current || loading) return;
    
    const now = Date.now();
    if (now - lastActionTimeRef.current < 1000) return; // Debounce 1 second
    
    if (!user || itemsToCheckout.length === 0) {
      Alert.alert('Error', 'Missing user info or no items to checkout.');
      return;
    }

    if (!selectedAddress) {
      Alert.alert('Error', 'Please select a delivery address before confirming your order.');
      if (isMountedRef.current) {
      setAddressModalVisible(true);
      }
      return;
    }

    // Show confirmation prompt before placing order
    Alert.alert(
      'Confirm Order',
      'Are you sure you want to confirm this order?',
      [
        {
          text: 'Cancel',
          style: 'cancel',
          onPress: () => {
            // User cancelled, do nothing
          }
        },
        {
          text: 'Confirm',
          style: 'default',
          onPress: async () => {
            if (!isMountedRef.current || orderLockRef.current) return;
            
            orderLockRef.current = true;
            lastActionTimeRef.current = Date.now();
            
            // User confirmed, proceed with order placement
    console.log('Starting checkout with:', {
      user: user.consumer_id,
      items: itemsToCheckout,
      address: selectedAddress
    });

    if (isMountedRef.current) {
    setLoading(true);
    }
    let allOrdersSuccessful = true;
    const orderResults = []; // Store order results with shop_id and order_id

    try {
      for (const item of itemsToCheckout) {
        // Parse coordinates from map string if not already in selectedAddress
        let lat = selectedAddress?.latitude;
        let lng = selectedAddress?.longitude;
        if (!lat || !lng) {
          const coords = parseMapStringToLatLng(selectedAddress?.map);
          if (coords) {
            lat = coords.latitude;
            lng = coords.longitude;
          }
        }
        
        // Validate that we have coordinates
        if (!lat || !lng) {
          Alert.alert('Error', 'Please select a valid delivery location with coordinates.');
          if (isMountedRef.current) {
          setLoading(false);
          }
          orderLockRef.current = false;
          allOrdersSuccessful = false;
          return;
        }
        
        // Store location coordinates in delivery_map (must be in "latitude, longitude" format)
        const deliveryMap = `${lat}, ${lng}`;
        const deliveryAddress = selectedAddress?.address || 'Delivery Location';
        
        const orderPayload = {
          consumer_id: user.consumer_id,
          shop_id: item.shop_id,
          container_id: item.container_id,
          quantity: item.quantity,
          price: item.price,
          total_price: item.price * item.quantity,
          purchase_type: item.purchaseType === 'Refill only' ? 'refill' : 'with_container',
        };
        
        // Use address_id if available (preferred method - references address table)
        // When a new address is added, it gets a database address_id which is stored in selectedAddress.address_id
        // This address_id will be recorded in the orders table
        if (selectedAddress?.address_id && selectedAddress.address_id > 0) {
          orderPayload.address_id = selectedAddress.address_id;
          console.log('Placing order with address_id:', selectedAddress.address_id);
        } else {
          // Fallback: Send address details for backward compatibility or new addresses
          orderPayload.delivery_address = deliveryAddress; // Readable address name
          orderPayload.delivery_map = deliveryMap; // Location coordinates (latitude, longitude)
          
        if (lat && lng && selectedAddress) {
          // Extract address components from the address string or use stored values
          const addressParts = selectedAddress.address ? selectedAddress.address.split(', ') : [];
          // Use the name from selectedAddress if available (for manually added addresses), otherwise use user's name
          orderPayload.address_name = selectedAddress.name || user.full_name || user.name || '';
          // Use contact number from selectedAddress if available (for manually added addresses), otherwise use user's contact
          orderPayload.address_contact_number = selectedAddress.contact_number || user.contact_number || '';
          orderPayload.address_street = selectedAddress.street || addressParts[0] || '';
          orderPayload.address_barangay = selectedAddress.barangay || '';
          orderPayload.address_city = selectedAddress.city || 
                                       addressParts.find(p => p.includes('City') || p.includes('city')) || 
                                       addressParts[addressParts.length - 2] || '';
          orderPayload.address_region = selectedAddress.region || 
                                        selectedAddress.province || 
                                        addressParts[addressParts.length - 1] || '';
          orderPayload.address_latitude = lat;
          orderPayload.address_longitude = lng;
          }
        }

        // Add scheduling data if order is scheduled
        if (isScheduled) {
          if (!scheduledDate) {
            Alert.alert('Error', 'Please select a delivery date for scheduled order.');
            if (isMountedRef.current) {
            setLoading(false);
            }
            orderLockRef.current = false;
            return;
          }
          orderPayload.is_scheduled = 1;
          // Convert date from dd/mm/yyyy to YYYY-MM-DD for backend
          let backendDate = scheduledDate;
          if (scheduledDate.includes('/')) {
            const parts = scheduledDate.split('/');
            if (parts.length === 3) {
              backendDate = `${parts[2]}-${parts[1]}-${parts[0]}`;
            }
          }
          orderPayload.scheduled_date = backendDate;
          orderPayload.scheduled_time = scheduledTime || null;
          orderPayload.recurrence_type = recurrenceType;
        } else {
          orderPayload.is_scheduled = 0;
        }

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), 30000);
        
        try {
        const response = await fetch(`${API_BASE_URL}/place_order.php`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(orderPayload),
            signal: controller.signal
        });
          clearTimeout(timeoutId);
          
          if (controller.signal.aborted || !isMountedRef.current) {
            orderLockRef.current = false;
            return;
          }
          
        const result = await response.json();
        console.log('Order response:', result);
        if (!result.success) {
          console.log('Order failed:', result);
          const errorMessage = result.error || 'Unknown error occurred';
          Alert.alert('Order Failed', `Failed to place order: ${errorMessage}`);
          allOrdersSuccessful = false;
            if (isMountedRef.current) {
              setLoading(false);
            }
            orderLockRef.current = false;
            return;
        } else {
          // Store order result with shop info
          orderResults.push({
            shop_id: item.shop_id,
            shop_name: item.shopName || 'Shop',
            order_id: result.order_id
          });
        }
        } catch (error) {
          clearTimeout(timeoutId);
          if (error.name === 'AbortError') {
            Alert.alert('Error', 'Request timeout. Please try again.');
          } else {
            Alert.alert('Error', 'Network error. Please check your connection.');
          }
          allOrdersSuccessful = false;
          if (isMountedRef.current) {
            setLoading(false);
          }
          orderLockRef.current = false;
          return;
        }
      }

      if (isMountedRef.current) {
      setLoading(false);
      }

      if (allOrdersSuccessful) {
        if (onOrderPlaced) onOrderPlaced();
        
        // Prepare order data for confirmation screen
        const orderData = {
          orderNumber: `20250928-${Date.now()}`,
          orderDate: new Date().toLocaleDateString('en-US', { 
            year: 'numeric', 
            month: 'long', 
            day: 'numeric' 
          }),
          paymentMethod: 'Cash on Delivery',
          shippingAddress: selectedAddress?.address || 'Delivery Location',
          items: itemsToCheckout.map(item => ({
            name: item.container_name || item.Container_Name,
            price: parseFloat(item.price),
            quantity: item.quantity
          })),
          courier: 'PureFlow Delivery',
          estimatedDelivery: 'Within 24 hours',
          orders: orderResults, // Include order results for rating
          consumer_id: user.consumer_id
        };

        if (!singleItem) clearCart();
        navigation.navigate('OrderConfirmation', { orderData });
        orderLockRef.current = false;
      } else {
        Alert.alert('Error', 'Some orders failed to process. Please try again.');
        orderLockRef.current = false;
      }
    } catch (error) {
      if (isMountedRef.current) {
      setLoading(false);
      }
      console.log('Network error:', error);
      Alert.alert('Network Error', 'Unable to connect to the server.');
      orderLockRef.current = false;
    }
          }
        }
      ]
    );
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
          'Please enable location services in your device settings to use this feature.',
          [{ text: 'OK', onPress: () => setAddressModalVisible(false) }]
        );
        return;
      }

      // Request location permissions
      let { status } = await Location.requestForegroundPermissionsAsync();
      
      if (status !== 'granted') {
        setIsGettingLocation(false);
        Alert.alert(
          'Permission Denied', 
          'Location permission is required to use your current location. Please enable location services in your device settings.',
          [{ text: 'OK', onPress: () => setAddressModalVisible(false) }]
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
      const coords = `${latitude.toFixed(6)}, ${longitude.toFixed(6)}`;
      
      // Try to get readable address from coordinates
      let readableAddress = 'Current Location (GPS)';
      let zipCode = '';
      let street = '';
      let city = '';
      let province = '';
      
      // First try: React Native's built-in reverse geocoding
      try {
        const reverseGeocodeResult = await Location.reverseGeocodeAsync({
          latitude,
          longitude
        });
        
        if (reverseGeocodeResult && reverseGeocodeResult.length > 0) {
          const location = reverseGeocodeResult[0];
          const addressParts = [];
          
          if (location.street) { addressParts.push(location.street); street = location.street; }
          if (location.city) { addressParts.push(location.city); city = location.city; }
          if (location.region) { addressParts.push(location.region); province = location.region; }
          if (location.country) addressParts.push(location.country);
          if (location.postalCode) { zipCode = location.postalCode; }
          
          if (addressParts.length > 0) {
            readableAddress = addressParts.join(', ');
            console.log('React Native geocoding successful:', readableAddress);
          }
        }
      } catch (rnError) {
        console.log('React Native geocoding failed:', rnError);
      }
      
      // Second try: OpenStreetMap if React Native didn't work or gave incomplete results
      if (readableAddress === 'Current Location (GPS)' || readableAddress.length < 10) {
        try {
          const addressResponse = await fetch(
            `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1&accept-language=en`
          );
          const addressData = await addressResponse.json();
          
          if (addressData.display_name) {
            // Extract the most relevant parts of the address
            const addressParts = addressData.display_name.split(', ');
            
            // Try to get a more meaningful address by taking more parts
            let relevantParts;
            if (addressParts.length >= 4) {
              // Take first 4 parts for more detailed address
              relevantParts = addressParts.slice(0, 4).join(', ');
            } else if (addressParts.length >= 3) {
              // Take first 3 parts
              relevantParts = addressParts.slice(0, 3).join(', ');
            } else {
              // Use all available parts
              relevantParts = addressParts.join(', ');
            }
            
            readableAddress = relevantParts;
            const a = addressData?.address || {};
            street = street || a.road || a.suburb || a.village || '';
            city = city || a.city || a.town || a.municipality || a.county || '';
            province = province || a.state || a.region || a.province || '';
            zipCode = zipCode || a.postcode || '';
            console.log('OpenStreetMap geocoding successful:', readableAddress);
          } else {
            console.log('No display_name in response:', addressData);
          }
        } catch (error) {
          console.log('OpenStreetMap geocoding failed:', error);
          
          // Fallback: Try to get a basic address using a different approach
          try {
            const fallbackResponse = await fetch(
              `https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=10&accept-language=en`
            );
            const fallbackData = await fallbackResponse.json();
            
            if (fallbackData.display_name) {
              const parts = fallbackData.display_name.split(', ');
              // Take just the city/area name
              if (parts.length >= 2) {
                readableAddress = `${parts[0]}, ${parts[1]}`;
              } else {
                readableAddress = parts[0];
              }
              console.log('Fallback geocoding successful:', readableAddress);
            }
          } catch (fallbackError) {
            console.log('Fallback geocoding also failed:', fallbackError);
            // Use coordinates as address if all else fails
            readableAddress = `GPS Location (${latitude.toFixed(4)}, ${longitude.toFixed(4)})`;
          }
        }
        // Final fallback for postcode if still missing
        if (!zipCode) {
          try {
            const bdc = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=en`);
            const bdcData = await bdc.json();
            zipCode = bdcData.postcode || bdcData.postcodeLocality || zipCode;
          } catch (_) {}
        }
      }
      
      const selectedAddr = {
        id: Date.now(),
        address: readableAddress,
        map: coords,
        street: street || '',
        city: city || '',
        region: province || '',
        province: province || '',
        zip_code: zipCode || '',
        latitude,
        longitude,
        isRegistered: false
      };
      setSelectedAddress(selectedAddr);
      saveSelectedAddress(selectedAddr);
      
      setIsGettingLocation(false);
      setAddressModalVisible(false);
      
      // Don't update existing addresses - new address will be created when order is placed

      // Show success message with the found address
      Alert.alert(
        'Location Set Successfully!', 
        `Your current location has been set as:\n\n${readableAddress}\n\nCoordinates: ${coords}`,
        [{ text: 'OK' }]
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
      setAddressModalVisible(false);
    }
  };

  // Format date to dd/mm/yyyy
  const formatDateForDisplay = (date) => {
    if (!date) return '';
    const d = new Date(date);
    const day = String(d.getDate()).padStart(2, '0');
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const year = d.getFullYear();
    return `${day}/${month}/${year}`;
  };

  // Format date to YYYY-MM-DD for backend
  const formatDateForBackend = (date) => {
    if (!date) return '';
    const d = new Date(date);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  // Format time to HH:MM
  const formatTimeForDisplay = (date) => {
    if (!date) return '';
    const d = new Date(date);
    const hours = String(d.getHours()).padStart(2, '0');
    const minutes = String(d.getMinutes()).padStart(2, '0');
    return `${hours}:${minutes}`;
  };

  // Handle date selection
  const handleDatePress = () => {
    setShowDatePicker(true);
    // Initialize with existing date or current date
    if (scheduledDate) {
      // Parse existing date (could be in dd/mm/yyyy or YYYY-MM-DD format)
      const dateParts = scheduledDate.includes('/') 
        ? scheduledDate.split('/').reverse()
        : scheduledDate.split('-');
      if (dateParts.length === 3) {
        const year = parseInt(dateParts[0]);
        const month = parseInt(dateParts[1]) - 1;
        const day = parseInt(dateParts[2]);
        setSelectedDate(new Date(year, month, day));
      }
    }
  };

  // Handle time selection
  const handleTimePress = () => {
    setShowTimePicker(true);
    // Initialize with existing time or current time
    if (scheduledTime) {
      const timeParts = scheduledTime.split(':');
      if (timeParts.length >= 2) {
        const hours = parseInt(timeParts[0]);
        const minutes = parseInt(timeParts[1]);
        const now = new Date();
        setSelectedTime(new Date(now.getFullYear(), now.getMonth(), now.getDate(), hours, minutes));
      }
    }
  };

  // Handle date change from picker
  const handleDateChange = (event, date) => {
    setShowDatePicker(Platform.OS === 'ios');
    if (date) {
      setSelectedDate(date);
      setScheduledDate(formatDateForDisplay(date));
    }
  };

  // Handle time change from picker
  const handleTimeChange = (event, date) => {
    setShowTimePicker(Platform.OS === 'ios');
    if (date) {
      setSelectedTime(date);
      setScheduledTime(formatTimeForDisplay(date));
    }
  };

  return (
    <View style={styles.container}>
      <ConsumerNavBar navigation={navigation} search={search} setSearch={setSearch} user={user} />
      <ScrollView style={styles.scrollView}>
        <View style={styles.card}>
          {itemsToCheckout.map((item, index) => (
            <View key={item.container_id}>
              <View style={styles.shopHeader}>
                <FontAwesome5 name="store" size={24} color="#666" style={styles.shopIcon} />
                <Text style={styles.shopName}>{item.shopName}</Text>
              </View>
              <View style={styles.itemContainer}>
                {item.image_base64 ? (
                  <Image 
                    source={{ uri: `data:image/jpeg;base64,${item.image_base64}` }} 
                    style={styles.itemImage} 
                    resizeMode="cover"
                  />
                ) : item.image_path ? (
                  <Image 
                    source={{ uri: `${API_BASE_URL}/${item.image_path}` }} 
                    style={styles.itemImage} 
                    resizeMode="cover"
                  />
                ) : (
                  <Image 
                    source={require('../assets/Gallons.jpg')} 
                    style={styles.itemImage} 
                    resizeMode="contain"
                  />
                )}
                <View style={styles.itemDetails}>
                  <Text style={styles.itemName}>{item.container_name || item.Container_Name}</Text>
                  <Text style={styles.itemPrice}>Price: ₱{Number(item.price).toFixed(2)}</Text>
                  {item.purchaseType && (
                    <Text style={styles.itemPurchaseType}>Option: {item.purchaseType}</Text>
                  )}
                  <Text style={styles.itemQuantity}>Quantity: {item.quantity}</Text>
                  <Text style={styles.itemSubtotal}>Subtotal: ₱{(Number(item.price) * item.quantity).toFixed(2)}</Text>
                </View>
              </View>
              {index < itemsToCheckout.length - 1 && <View style={styles.divider} />}
            </View>
          ))}

          <View style={styles.addressSection}>
            {selectedAddress ? (
              <>
            <View style={styles.addressHeader}>
              <Text style={styles.addressLabel}>Address: {selectedAddress.address}</Text>
              {selectedAddress.isRegistered && (
                <View style={styles.registeredIndicator}>
                  <Text style={styles.registeredIndicatorText}>Registered</Text>
                </View>
              )}
            </View>
            <Text style={styles.addressLabel}>Maps: {selectedAddress.map}</Text>
              </>
            ) : (
              <View style={styles.addressHeader}>
                <Text style={styles.addressLabel}>No address selected</Text>
                <TouchableOpacity 
                  style={styles.selectAddressButton}
                  onPress={() => setAddressModalVisible(true)}
                >
                  <Text style={styles.selectAddressButtonText}>Select Address</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          <View style={styles.totalSection}>
            <Text style={styles.totalText}>Total: ₱{Number(total).toFixed(2)}</Text>
          </View>

          {/* Schedule Order Section */}
          <View style={styles.scheduleSection}>
            <TouchableOpacity 
              style={styles.scheduleToggle}
              onPress={() => {
                setScheduleModalVisible(true);
                if (!isScheduled) {
                  setIsScheduled(true);
                }
              }}
            >
              <View style={styles.checkboxContainer}>
                <View style={[styles.checkbox, isScheduled && styles.checkboxChecked]}>
                  {isScheduled && <Text style={styles.checkmark}>✓</Text>}
                </View>
                <Text style={styles.scheduleLabel}>Schedule for later delivery</Text>
              </View>
            </TouchableOpacity>

          </View>

          <View style={styles.buttonContainer}>
            <TouchableOpacity 
              style={styles.changeAddressButton} 
              onPress={() => setAddressModalVisible(true)}
            >
              <Text style={styles.changeAddressText}>Change Address</Text>
            </TouchableOpacity>

            <TouchableOpacity 
              style={[styles.confirmButton, loading && styles.disabledButton]}
              onPress={handleConfirmOrder}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Text style={styles.confirmButtonText}>Confirm Order</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>

      <Modal
        visible={addressModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setAddressModalVisible(false)}
      >
        <View style={styles.modalContainer}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Select Delivery Address</Text>
            <ScrollView style={{ maxHeight: 400 }}>
              {addresses.length === 0 ? (
                <View style={styles.emptyAddressContainer}>
                  <Text style={styles.emptyAddressText}>No saved addresses yet.</Text>
                  <Text style={styles.emptyAddressSubtext}>Add a new address below to get started.</Text>
                </View>
              ) : (
                addresses.map((address) => (
              <TouchableOpacity 
                key={address.id} 
                style={[
                  styles.addressItem,
                  address.isRegistered && styles.registeredAddressItem
                ]} 
                onPress={() => handleSelectAddress(address)}
              >
                <View style={{ flex: 1 }}>
                {address.isRegistered && (
                  <View style={styles.registeredBadge}>
                    <Text style={styles.registeredBadgeText}>Registered</Text>
                  </View>
                )}
                <Text style={styles.addressText}>{address.address}</Text>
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
                <Text style={styles.mapText}>{address.map}</Text>
                </View>
              </TouchableOpacity>
                ))
              )}
            <TouchableOpacity 
              style={styles.addressItem} 
                onPress={() => {
                  setNewAddress({ 
                    name: user?.full_name || user?.name || '', 
                    phone: user?.contact_number || '',
                    street: '', 
                    barangay: '',
                    map: '',
                    isDefault: false,
                    label: null
                  });
                  setShowAddAddress(true);
                }}
            >
              <Text style={styles.addressText}>Add New Address</Text>
            </TouchableOpacity>
            <TouchableOpacity 
              style={styles.addressItem} 
              onPress={handleOpenMapPicker}
            >
              <Text style={styles.addressText}>🗺️ Pick on Map</Text>
            </TouchableOpacity>
            <TouchableOpacity 
              style={styles.addressItem} 
              onPress={handleUseCurrentLocation}
              disabled={isGettingLocation}
            >
              {isGettingLocation ? (
                <View style={styles.loadingContainer}>
                  <ActivityIndicator size="small" color="#3FE0E8" />
                  <Text style={styles.addressText}>Getting your location...</Text>
                </View>
              ) : (
                <Text style={styles.addressText}>📍 Use Current Location</Text>
              )}
            </TouchableOpacity>
            {showAddAddress && (
              <View style={styles.addNewAddressForm}>
                <Text style={styles.formSectionTitle}>Address</Text>
                
                <Text style={styles.addNewAddressLabel}>Full Name</Text>
                <TextInput
                  style={styles.addNewAddressInput}
                  placeholder="Full Name"
                  value={newAddress.name}
                  onChangeText={(text) => setNewAddress({ ...newAddress, name: text })}
                  defaultValue={user?.full_name || user?.name || ''}
                />
                
                <Text style={styles.addNewAddressLabel}>Phone Number</Text>
                <TextInput
                  style={styles.addNewAddressInput}
                  placeholder="Phone Number"
                  value={newAddress.phone}
                  onChangeText={(text) => setNewAddress({ ...newAddress, phone: text })}
                  keyboardType="phone-pad"
                  defaultValue={user?.contact_number || ''}
                />
                
                <Text style={styles.addNewAddressLabel}>Region, Province, City, Barangay</Text>
                <TouchableOpacity 
                  style={styles.pickMapButton}
                  onPress={handlePickLocationForNewAddress}
                >
                  <Text style={styles.pickMapButtonText}>Pick on Map</Text>
                  <AntDesign name="right" size={16} color="#666" />
                </TouchableOpacity>
                {newAddress.map ? (
                  <Text style={styles.mapCoordinatesText}>{newAddress.map}</Text>
                ) : null}
                
                <Text style={styles.addNewAddressLabel}>Street Name, Building, House No.</Text>
                <TextInput
                  style={styles.addNewAddressInput}
                  placeholder="Street Name, Building, House No."
                  value={newAddress.street}
                  onChangeText={(text) => setNewAddress({ ...newAddress, street: text })}
                />
                
                <Text style={styles.addNewAddressLabel}>Barangay</Text>
                <TextInput
                  style={styles.addNewAddressInput}
                  placeholder="Barangay"
                  value={newAddress.barangay}
                  onChangeText={(text) => setNewAddress({ ...newAddress, barangay: text })}
                />
                
                <View style={styles.defaultAddressRow}>
                  <Text style={styles.defaultAddressLabel}>Set as Default Address</Text>
                  <TouchableOpacity
                    style={[styles.toggleSwitch, newAddress.isDefault && styles.toggleSwitchActive]}
                    onPress={() => setNewAddress({ ...newAddress, isDefault: !newAddress.isDefault })}
                  >
                    <View style={[styles.toggleCircle, newAddress.isDefault && styles.toggleCircleActive]} />
                  </TouchableOpacity>
                </View>
                
                <View style={styles.labelAsRow}>
                  <Text style={styles.labelAsLabel}>Label As</Text>
                  <View style={styles.labelButtonsContainer}>
                    <TouchableOpacity
                      style={[styles.labelButton, newAddress.label === 'work' && styles.labelButtonActive]}
                      onPress={() => setNewAddress({ ...newAddress, label: newAddress.label === 'work' ? null : 'work' })}
                    >
                      <Text style={[styles.labelButtonText, newAddress.label === 'work' && styles.labelButtonTextActive]}>Work</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.labelButton, newAddress.label === 'home' && styles.labelButtonActive]}
                      onPress={() => setNewAddress({ ...newAddress, label: newAddress.label === 'home' ? null : 'home' })}
                    >
                      <Text style={[styles.labelButtonText, newAddress.label === 'home' && styles.labelButtonTextActive]}>Home</Text>
                    </TouchableOpacity>
                  </View>
                </View>
                
                <TouchableOpacity 
                  style={styles.submitButton} 
                  onPress={handleAddNewAddress}
                >
                  <Text style={styles.submitButtonText}>Submit</Text>
                </TouchableOpacity>
              </View>
            )}
            </ScrollView>
            <View style={styles.modalButtons}>
              <TouchableOpacity 
                style={styles.modalButton} 
                onPress={() => setAddressModalVisible(false)}
              >
                <Text style={styles.modalButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={[styles.modalButton, styles.confirmModalButton]}
                onPress={handleConfirmAddress}
              >
                <Text style={styles.confirmModalButtonText}>Confirm</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Map Picker Modal */}
      <Modal
        visible={mapPickerVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setMapPickerVisible(false)}
      >
        <View style={styles.modalContainer}>
          <View style={[styles.modalContent, { padding: 0 }]}> 
            <View style={{ padding: 16, borderBottomWidth: 1, borderBottomColor: '#eee' }}>
              <Text style={styles.modalTitle}>Pin Your Delivery Location</Text>
              <Text style={{ color: '#666' }}>Drag the marker to your exact location.</Text>
            </View>
            {isMapInitializing || !mapRegion ? (
              <View style={{ height: 400, alignItems: 'center', justifyContent: 'center' }}>
                <ActivityIndicator size="large" color="#3FE0E8" />
              </View>
            ) : (
              <MapView
                style={{ height: 400, width: '100%' }}
                initialRegion={mapRegion}
                onRegionChangeComplete={(r) => setMapRegion(r)}
              >
                <UrlTile urlTemplate="https://a.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png" maximumZ={19} tileSize={256} />
                {pickedCoords && (
                  <Marker
                    draggable
                    coordinate={pickedCoords}
                    onDragEnd={(e) => setPickedCoords(e.nativeEvent.coordinate)}
                  />
                )}
              </MapView>
            )}
            <View style={{ paddingHorizontal: 16, paddingTop: 10 }}>
            </View>
            <View style={[styles.modalButtons, { paddingHorizontal: 12 }]}>
              <TouchableOpacity 
                style={styles.modalButton} 
                onPress={() => setMapPickerVisible(false)}
              >
                <Text style={styles.modalButtonText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity 
                style={[styles.modalButton, styles.confirmModalButton]}
                onPress={showAddAddress ? handleConfirmMapPickForNewAddress : handleConfirmMapPick}
              >
                <Text style={styles.confirmModalButtonText}>Use This Location</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* Schedule Delivery Modal */}
      <Modal
        visible={scheduleModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setScheduleModalVisible(false)}
      >
        <View style={styles.modalContainer}>
          <View style={styles.scheduleModalContent}>
            {/* Header with checkbox and close button */}
            <View style={styles.scheduleModalHeader}>
              <View style={styles.checkboxContainer}>
                <View style={[styles.checkbox, isScheduled && styles.checkboxChecked]}>
                  {isScheduled && <Text style={styles.checkmark}>✓</Text>}
                </View>
                <Text style={styles.scheduleModalTitle}>Schedule for later delivery</Text>
              </View>
              <TouchableOpacity 
                style={styles.scheduleModalClose}
                onPress={() => setScheduleModalVisible(false)}
              >
                <AntDesign name="close" size={22} color="#666" />
              </TouchableOpacity>
            </View>

            <ScrollView style={styles.scheduleModalScroll} showsVerticalScrollIndicator={false}>
              {/* Delivery Date */}
              <View style={styles.scheduleFieldContainer}>
                <Text style={styles.scheduleFieldLabel}>Delivery Date *</Text>
                <View style={styles.scheduleInputWrapper}>
                  <TextInput
                    style={styles.scheduleModalInput}
                    placeholder="dd/mm/yyyy"
                    value={scheduledDate}
                    onChangeText={setScheduledDate}
                    placeholderTextColor="#aaa"
                  />
                  <TouchableOpacity 
                    style={styles.scheduleInputIcon}
                    onPress={handleDatePress}
                  >
                    <AntDesign name="calendar" size={20} color="#666" />
                  </TouchableOpacity>
                </View>
              </View>

              {/* Preferred Time */}
              <View style={styles.scheduleFieldContainer}>
                <Text style={styles.scheduleFieldLabel}>Preferred Time (Optional)</Text>
                <View style={styles.scheduleInputWrapper}>
                  <TextInput
                    style={styles.scheduleModalInput}
                    placeholder="--:-- --"
                    value={scheduledTime}
                    onChangeText={setScheduledTime}
                    placeholderTextColor="#aaa"
                  />
                  <TouchableOpacity 
                    style={styles.scheduleInputIcon}
                    onPress={handleTimePress}
                  >
                    <AntDesign name="clockcircleo" size={20} color="#666" />
                  </TouchableOpacity>
                </View>
              </View>

              {/* Repeat Order */}
              <View style={styles.scheduleFieldContainer}>
                <Text style={styles.scheduleFieldLabel}>Repeat Order</Text>
                <View style={styles.recurrencePillsContainer}>
                  <TouchableOpacity
                    style={[styles.recurrencePill, recurrenceType === 'none' && styles.recurrencePillActive]}
                    onPress={() => setRecurrenceType('none')}
                  >
                    <Text style={[styles.recurrencePillText, recurrenceType === 'none' && styles.recurrencePillTextActive]}>One-time</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.recurrencePill, recurrenceType === 'weekly' && styles.recurrencePillActive]}
                    onPress={() => setRecurrenceType('weekly')}
                  >
                    <Text style={[styles.recurrencePillText, recurrenceType === 'weekly' && styles.recurrencePillTextActive]}>Weekly</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.recurrencePill, recurrenceType === 'biweekly' && styles.recurrencePillActive]}
                    onPress={() => setRecurrenceType('biweekly')}
                  >
                    <Text style={[styles.recurrencePillText, recurrenceType === 'biweekly' && styles.recurrencePillTextActive]}>Bi-weekly</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.recurrencePill, recurrenceType === 'monthly' && styles.recurrencePillActive]}
                    onPress={() => setRecurrenceType('monthly')}
                  >
                    <Text style={[styles.recurrencePillText, recurrenceType === 'monthly' && styles.recurrencePillTextActive]}>Monthly</Text>
                  </TouchableOpacity>
                </View>
              </View>

              {/* Delivery Address */}
              <View style={styles.scheduleFieldContainer}>
                <Text style={styles.scheduleFieldLabel}>Delivery Address</Text>
                <View style={styles.scheduleAddressContainer}>
                  {selectedAddress ? (
                    <Text style={styles.scheduleAddressText}>{selectedAddress.address}</Text>
                  ) : (
                    <Text style={styles.scheduleAddressEmpty}>No address found. Please add one.</Text>
                  )}
                </View>
                <TouchableOpacity 
                  style={styles.scheduleChangeAddressButton}
                  onPress={() => {
                    setScheduleModalVisible(false);
                    setAddressModalVisible(true);
                  }}
                >
                  <Text style={styles.scheduleChangeAddressText}>Change Address</Text>
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* Date Picker */}
      {showDatePicker && Platform.OS === 'android' && (
        <DateTimePicker
          value={selectedDate}
          mode="date"
          display="default"
          onChange={handleDateChange}
          minimumDate={new Date()}
        />
      )}
      {showDatePicker && Platform.OS === 'ios' && (
        <Modal
          visible={showDatePicker}
          transparent
          animationType="slide"
          onRequestClose={() => setShowDatePicker(false)}
        >
          <View style={styles.pickerModalOverlay}>
            <View style={styles.pickerModalContent}>
              <View style={styles.pickerModalHeader}>
                <Text style={styles.pickerModalTitle}>Select Delivery Date</Text>
                <TouchableOpacity onPress={() => setShowDatePicker(false)}>
                  <Text style={styles.pickerModalDone}>Done</Text>
                </TouchableOpacity>
              </View>
              <DateTimePicker
                value={selectedDate}
                mode="date"
                display="spinner"
                onChange={handleDateChange}
                minimumDate={new Date()}
                style={styles.pickerStyle}
              />
            </View>
          </View>
        </Modal>
      )}

      {/* Time Picker */}
      {showTimePicker && Platform.OS === 'android' && (
        <DateTimePicker
          value={selectedTime}
          mode="time"
          display="default"
          onChange={handleTimeChange}
          is24Hour={true}
        />
      )}
      {showTimePicker && Platform.OS === 'ios' && (
        <Modal
          visible={showTimePicker}
          transparent
          animationType="slide"
          onRequestClose={() => setShowTimePicker(false)}
        >
          <View style={styles.pickerModalOverlay}>
            <View style={styles.pickerModalContent}>
              <View style={styles.pickerModalHeader}>
                <Text style={styles.pickerModalTitle}>Select Time</Text>
                <TouchableOpacity onPress={() => setShowTimePicker(false)}>
                  <Text style={styles.pickerModalDone}>Done</Text>
                </TouchableOpacity>
              </View>
              <DateTimePicker
                value={selectedTime}
                mode="time"
                display="spinner"
                onChange={handleTimeChange}
                is24Hour={true}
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
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  scrollView: {
    flex: 1,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 15,
    margin: 15,
    padding: 15,
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  shopHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 15,
  },
  shopIcon: {
    marginRight: 10,
  },
  shopName: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
  },
  itemContainer: {
    flexDirection: 'row',
    padding: 10,
  },
  itemImage: {
    width: 80,
    height: 80,
    borderRadius: 10,
    marginRight: 15,
  },
  itemDetails: {
    flex: 1,
  },
  itemName: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 4,
  },
  itemPrice: {
    fontSize: 15,
    color: '#666',
  },
  itemQuantity: {
    fontSize: 15,
    color: '#666',
  },
  itemSubtotal: {
    fontSize: 15,
    fontWeight: '600',
    color: '#3FE0E8',
    marginTop: 4,
  },
  itemPurchaseType: {
    fontSize: 13,
    color: '#3578C9',
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: '#eee',
    marginVertical: 15,
  },
  addressSection: {
    backgroundColor: '#f8f9fa',
    padding: 15,
    borderRadius: 10,
    marginBottom: 20,
    borderLeftWidth: 4,
    borderLeftColor: '#3FE0E8',
  },
  addressHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  addressLabel: {
    fontSize: 15,
    color: '#333',
    marginRight: 10,
  },
  registeredIndicator: {
    backgroundColor: '#4db6ac', // Darker green for the badge
    borderRadius: 10,
    paddingVertical: 4,
    paddingHorizontal: 8,
  },
  registeredIndicatorText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  selectAddressButton: {
    backgroundColor: '#3FE0E8',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 16,
    marginTop: 8,
  },
  selectAddressButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  emptyAddressContainer: {
    padding: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyAddressText: {
    fontSize: 16,
    color: '#666',
    fontWeight: '500',
    marginBottom: 8,
  },
  emptyAddressSubtext: {
    fontSize: 14,
    color: '#999',
    textAlign: 'center',
  },
  totalSection: {
    alignItems: 'flex-end',
    marginBottom: 20,
  },
  totalText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
  },
  scheduleSection: {
    backgroundColor: '#f8f9fa',
    padding: 15,
    borderRadius: 10,
    marginBottom: 20,
    borderLeftWidth: 4,
    borderLeftColor: '#3FE0E8',
  },
  scheduleToggle: {
    marginBottom: 10,
  },
  checkboxContainer: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  checkbox: {
    width: 24,
    height: 24,
    borderWidth: 2,
    borderColor: '#3FE0E8',
    borderRadius: 4,
    marginRight: 10,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  checkboxChecked: {
    backgroundColor: '#3FE0E8',
  },
  checkmark: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  scheduleLabel: {
    fontSize: 16,
    color: '#333',
    fontWeight: '500',
  },
  scheduleOptions: {
    marginTop: 15,
    paddingTop: 15,
    borderTopWidth: 1,
    borderTopColor: '#e0e0e0',
  },
  scheduleInputContainer: {
    marginBottom: 15,
  },
  scheduleInputLabel: {
    fontSize: 14,
    color: '#666',
    marginBottom: 8,
    fontWeight: '500',
  },
  scheduleInput: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    padding: 12,
    fontSize: 15,
    color: '#333',
  },
  recurrenceContainer: {
    marginTop: 10,
  },
  recurrenceButtons: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  recurrenceButton: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 20,
    paddingVertical: 8,
    paddingHorizontal: 16,
    marginRight: 8,
    marginBottom: 8,
  },
  recurrenceButtonActive: {
    backgroundColor: '#3FE0E8',
    borderColor: '#3FE0E8',
  },
  recurrenceButtonText: {
    fontSize: 14,
    color: '#666',
    fontWeight: '500',
  },
  recurrenceButtonTextActive: {
    color: '#fff',
    fontWeight: '600',
  },
  buttonContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  changeAddressButton: {
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#3FE0E8',
    borderRadius: 25,
    paddingVertical: 12,
    paddingHorizontal: 20,
    flex: 1,
    marginRight: 10,
  },
  changeAddressText: {
    color: '#3FE0E8',
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  confirmButton: {
    backgroundColor: '#3FE0E8',
    borderRadius: 25,
    paddingVertical: 12,
    paddingHorizontal: 20,
    flex: 1,
  },
  confirmButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    textAlign: 'center',
  },
  disabledButton: {
    opacity: 0.7,
  },
  modalContainer: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    marginBottom: 20,
    color: '#333',
  },
  addressItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 15,
    backgroundColor: '#f8f8f8',
    borderRadius: 10,
    marginBottom: 15,
  },
  registeredAddressItem: {
    backgroundColor: '#e0f7fa', // Light blue background for registered addresses
    borderWidth: 1,
    borderColor: '#b2ebf2', // Light blue border
  },
  registeredBadge: {
    backgroundColor: '#4db6ac', // Darker green for the badge
    borderRadius: 10,
    paddingVertical: 4,
    paddingHorizontal: 8,
    marginRight: 10,
  },
  registeredBadgeText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  addressText: {
    fontSize: 16,
    color: '#333',
    marginBottom: 5,
    flex: 1,
  },
  mapText: {
    fontSize: 14,
    color: '#666',
  },
  addressDetailText: {
    fontSize: 12,
    color: '#666',
    marginTop: 2,
  },
  modalButtons: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    marginTop: 20,
  },
  modalButton: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 20,
    marginLeft: 10,
  },
  modalButtonText: {
    color: '#666',
    fontSize: 16,
  },
  confirmModalButton: {
    backgroundColor: '#3FE0E8',
  },
  confirmModalButtonText: {
    color: '#fff',
    fontWeight: '600',
    fontSize: 16,
  },
  addNewAddressForm: {
    marginTop: 20,
    paddingTop: 15,
    borderTopWidth: 1,
    borderTopColor: '#eee',
  },
  formSectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 20,
  },
  addNewAddressLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: '#666',
    marginBottom: 8,
    marginTop: 12,
  },
  addNewAddressInput: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    padding: 14,
    marginBottom: 8,
    fontSize: 15,
    color: '#333',
    backgroundColor: '#fff',
  },
  pickMapButton: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    padding: 14,
    marginBottom: 8,
    backgroundColor: '#fff',
  },
  pickMapButtonText: {
    fontSize: 15,
    color: '#333',
  },
  mapCoordinatesText: {
    fontSize: 12,
    color: '#666',
    marginTop: -4,
    marginBottom: 8,
    paddingLeft: 4,
  },
  defaultAddressRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 20,
    marginBottom: 20,
    paddingVertical: 12,
  },
  defaultAddressLabel: {
    fontSize: 15,
    color: '#333',
    fontWeight: '500',
  },
  toggleSwitch: {
    width: 50,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#ccc',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  toggleSwitchActive: {
    backgroundColor: '#3FE0E8',
  },
  toggleCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: '#fff',
    alignSelf: 'flex-start',
  },
  toggleCircleActive: {
    alignSelf: 'flex-end',
  },
  labelAsRow: {
    marginBottom: 20,
  },
  labelAsLabel: {
    fontSize: 15,
    color: '#333',
    fontWeight: '500',
    marginBottom: 12,
  },
  labelButtonsContainer: {
    flexDirection: 'row',
    gap: 10,
  },
  labelButton: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 20,
    backgroundColor: '#fff',
  },
  labelButtonActive: {
    backgroundColor: '#3FE0E8',
    borderColor: '#3FE0E8',
  },
  labelButtonText: {
    fontSize: 14,
    color: '#666',
    fontWeight: '500',
  },
  labelButtonTextActive: {
    color: '#fff',
    fontWeight: '600',
  },
  submitButton: {
    backgroundColor: '#E0E0E0',
    borderRadius: 8,
    paddingVertical: 16,
    alignItems: 'center',
    marginTop: 10,
    marginBottom: 20,
  },
  submitButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  loadingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  // Schedule Modal Styles
  scheduleModalContent: {
    backgroundColor: '#fff',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    maxHeight: '90%',
  },
  scheduleModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
    paddingBottom: 15,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  scheduleModalTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
    marginLeft: 10,
  },
  scheduleModalClose: {
    padding: 5,
  },
  scheduleModalScroll: {
    maxHeight: '85%',
  },
  scheduleFieldContainer: {
    marginBottom: 20,
  },
  scheduleFieldLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: '#666',
    marginBottom: 8,
  },
  scheduleInputWrapper: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    backgroundColor: '#fff',
  },
  scheduleModalInput: {
    flex: 1,
    padding: 14,
    fontSize: 15,
    color: '#333',
  },
  scheduleInputIcon: {
    padding: 14,
    borderLeftWidth: 1,
    borderLeftColor: '#eee',
  },
  recurrencePillsContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  recurrencePill: {
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#ddd',
    backgroundColor: '#fff',
    marginRight: 8,
    marginBottom: 8,
  },
  recurrencePillActive: {
    backgroundColor: '#3FE0E8',
    borderColor: '#3FE0E8',
  },
  recurrencePillText: {
    fontSize: 14,
    color: '#666',
    fontWeight: '500',
  },
  recurrencePillTextActive: {
    color: '#fff',
    fontWeight: '600',
  },
  scheduleAddressContainer: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    padding: 14,
    minHeight: 100,
    backgroundColor: '#f8f9fa',
    marginBottom: 12,
  },
  scheduleAddressText: {
    fontSize: 15,
    color: '#333',
    lineHeight: 20,
  },
  scheduleAddressEmpty: {
    fontSize: 15,
    color: '#999',
    fontStyle: 'italic',
  },
  scheduleChangeAddressButton: {
    borderWidth: 1,
    borderColor: '#3FE0E8',
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 20,
    backgroundColor: '#fff',
    alignSelf: 'flex-start',
  },
  scheduleChangeAddressText: {
    color: '#3FE0E8',
    fontSize: 15,
    fontWeight: '600',
  },
  // Date/Time Picker Modal Styles
  pickerModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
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
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  pickerModalTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
  },
  pickerModalDone: {
    fontSize: 16,
    color: '#3FE0E8',
    fontWeight: '600',
  },
  pickerStyle: {
    height: 200,
  },
}); 