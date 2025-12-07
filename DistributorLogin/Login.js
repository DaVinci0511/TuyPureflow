import React, { useState } from 'react';
import { View, Text, TextInput, StyleSheet, TouchableOpacity, Image, Dimensions, Modal, Platform, ScrollView, ActivityIndicator, Alert } from 'react-native';
import { Picker } from '@react-native-picker/picker';
import * as Location from 'expo-location';
import MapView, { Marker } from 'react-native-maps';
import * as DocumentPicker from 'expo-document-picker';
import CheckBox from 'react-native-check-box';
import * as FileSystem from 'expo-file-system/legacy';
import { Ionicons } from '@expo/vector-icons';

const { width } = Dimensions.get('window');
const CARD_MAX_WIDTH = width > 500 ? 500 : width - 32;

// Set your backend base URL here using your IPv4 address and correct folder
import { API_BASE_URL } from '../config/api';

export default function Login({ navigation }) {
  const [step, setStep] = useState(1);
  // Step 1 fields
  const [businessName, setBusinessName] = useState('');
  const [ownerName, setOwnerName] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [email, setEmail] = useState('');
  const [operatingHours, setOperatingHours] = useState('');
  // Step 2 fields
  const [street, setStreet] = useState('');
  const [city, setCity] = useState('Tuy');
  const [region, setRegion] = useState('CALABARZON (Region IV-A)');
  const [location, setLocation] = useState('');
  const [locationCoords, setLocationCoords] = useState(null);
  const [locationLoading, setLocationLoading] = useState(false);
  
  // Map picker state
  const [mapPickerVisible, setMapPickerVisible] = useState(false);
  const [mapRegion, setMapRegion] = useState(null);
  const [pickedCoords, setPickedCoords] = useState(null);
  const [isMapInitializing, setIsMapInitializing] = useState(false);
  // Step 3 fields
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  // Step 4 fields
  const [mayorsBusinessPermitFile, setMayorsBusinessPermitFile] = useState(null);
  const [sanitaryPermitFile, setSanitaryPermitFile] = useState(null);
  const [dtiSecRegistrationFile, setDtiSecRegistrationFile] = useState(null);
  const [optionalCertificateFile, setOptionalCertificateFile] = useState(null);
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [agreePrivacy, setAgreePrivacy] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Example data for dropdowns
  const cities = ['Tuy'];
  const regions = ['CALABARZON (Region IV-A)'];

  // Check if coordinates are within Tuy, Batangas bounds
  const isWithinTuyBatangas = (lat, lng) => {
    // Tuy, Batangas approximate bounds:
    // Latitude: 13.90 to 14.10 (inclusive)
    // Longitude: 120.65 to 120.80 (inclusive)
    
    // Ensure coordinates are valid numbers
    const latNum = typeof lat === 'number' ? lat : parseFloat(lat);
    const lngNum = typeof lng === 'number' ? lng : parseFloat(lng);
    
    if (isNaN(latNum) || isNaN(lngNum) || !isFinite(latNum) || !isFinite(lngNum)) {
      return false;
    }
    
    // Strict bounds checking
    const withinLat = latNum >= 13.90 && latNum <= 14.10;
    const withinLng = lngNum >= 120.65 && lngNum <= 120.80;
    const withinBounds = withinLat && withinLng;
    
    return withinBounds;
  };

  const getCurrentLocationAndSet = async () => {
    setLocationLoading(true);
    let { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      alert('Permission to access location was denied');
      setLocationLoading(false);
      return;
    }
    try {
      let userLocation = await Location.getCurrentPositionAsync({});
      const lat = userLocation.coords.latitude;
      const lng = userLocation.coords.longitude;
      
      // CRITICAL: Validate location is within Tuy, Batangas BEFORE saving
      const latNum = parseFloat(lat);
      const lngNum = parseFloat(lng);
      
      if (isNaN(latNum) || isNaN(lngNum) || !isFinite(latNum) || !isFinite(lngNum)) {
        setLocationLoading(false);
        Alert.alert('Error', 'Invalid location coordinates. Please try again or use "Pick Location on Map".');
        // Clear any existing location data
        setLocationCoords(null);
        setLocation('');
        setStreet('');
        return;
      }
      
      // Validate location is within Tuy, Batangas
      if (!isWithinTuyBatangas(latNum, lngNum)) {
        setLocationLoading(false);
        Alert.alert(
          'Location Outside Service Area',
          `Registration is only available for locations in Tuy, Batangas.\n\nYour current location (${latNum.toFixed(6)}, ${lngNum.toFixed(6)}) is outside the service area.\n\nPlease use "Pick Location on Map" to select a location within Tuy, Batangas.`,
          [{ text: 'OK' }]
        );
        // CRITICAL: Clear any existing location data to prevent saving invalid location
        setLocationCoords(null);
        setLocation('');
        setStreet('');
        return; // Exit without saving
      }
      
      // Only save location if validation passes
      setLocationCoords({
        latitude: latNum,
        longitude: lngNum,
      });
      
      // Reverse geocode to get address
      const results = await Location.reverseGeocodeAsync({
        latitude: latNum,
        longitude: lngNum,
      });
      
      if (results && results.length > 0) {
        const addr = results[0];
        const addressString = `${addr.street || ''} ${addr.name || ''}, ${addr.city || ''}, ${addr.region || ''}`.trim();
        setLocation(addressString || `${latNum.toFixed(5)}, ${lngNum.toFixed(5)}`);
        
        // Update street if available
        if (addr.street) {
          setStreet(addr.street);
        }
      } else {
        setLocation(`${latNum.toFixed(5)}, ${lngNum.toFixed(5)}`);
      }
      
      // Final validation check after reverse geocoding
      if (!isWithinTuyBatangas(latNum, lngNum)) {
        Alert.alert(
          'Location Outside Service Area',
          'The selected location is outside Tuy, Batangas. Please use "Pick Location on Map" to select a valid location.',
          [{ text: 'OK' }]
        );
        // Clear location data
        setLocationCoords(null);
        setLocation('');
        setStreet('');
      }
    } catch (e) {
      alert('Failed to get location');
      // Clear location data on error
      setLocationCoords(null);
      setLocation('');
      setStreet('');
    }
    setLocationLoading(false);
  };

  // Open map picker - Always centers on Tuy, Batangas
  const openMapPicker = async () => {
    try {
      setIsMapInitializing(true);
      // Always default to Tuy, Batangas coordinates
      const tuyBatangasCoords = { latitude: 14.0181, longitude: 120.7271 };
      let center = tuyBatangasCoords;
      
      // Only use existing locationCoords if user has already selected a location (should be within Tuy, Batangas)
      if (locationCoords && locationCoords.latitude && locationCoords.longitude) {
        center = { latitude: locationCoords.latitude, longitude: locationCoords.longitude };
      }
      
      setPickedCoords(center);
      setMapRegion({ latitude: center.latitude, longitude: center.longitude, latitudeDelta: 0.01, longitudeDelta: 0.01 });
      setMapPickerVisible(true);
    } catch (e) {
      Alert.alert('Error', 'Unable to open map picker.');
    } finally {
      setIsMapInitializing(false);
    }
  };

  // Extract address from React Native geocoding
  const extractFromRN = (r) => ({
    street: r.street || '',
    city: r.city || r.subregion || r.district || '',
    province: r.region || '',
    zip_code: r.postalCode || '',
  });

  // Extract address from OpenStreetMap
  const extractFromOSM = (data) => {
    const a = data?.address || {};
    return {
      street: a.road || a.suburb || a.village || '',
      city: a.city || a.town || a.municipality || a.county || '',
      province: a.state || a.region || a.province || '',
      zip_code: a.postcode || '',
    };
  };

  // Confirm map pick and extract address details
  const confirmMapPick = async () => {
    if (!pickedCoords) { 
      Alert.alert('Error', 'No location selected. Please select a location on the map.');
      return; 
    }
    
    const { latitude, longitude } = pickedCoords;
    
    // Validate coordinates are valid numbers
    if (isNaN(latitude) || isNaN(longitude)) {
      Alert.alert('Error', 'Invalid coordinates. Please select a location again.');
      return;
    }
    
    // Validate location is within Tuy, Batangas - CRITICAL VALIDATION
    // Double-check coordinates are numbers
    const latNum = parseFloat(latitude);
    const lngNum = parseFloat(longitude);
    
    if (isNaN(latNum) || isNaN(lngNum) || !isFinite(latNum) || !isFinite(lngNum)) {
      Alert.alert('Error', 'Invalid coordinates. Please select a location again.');
      return;
    }
    
    // CRITICAL: Validate location is within Tuy, Batangas bounds FIRST
    // This validation MUST happen before ANY processing or state updates
    const isValidLocation = isWithinTuyBatangas(latNum, lngNum);
    
    if (!isValidLocation) {
      Alert.alert(
        'Location Outside Service Area',
        `Registration is only available for locations in Tuy, Batangas.\n\nThe selected location (${latNum.toFixed(6)}, ${lngNum.toFixed(6)}) is outside the service area.\n\nPlease select a location within Tuy, Batangas to continue.`,
        [{ text: 'OK' }]
      );
      // CRITICAL: Clear any existing location data to prevent saving invalid location
      setLocationCoords(null);
      setLocation('');
      setStreet('');
      // DO NOT proceed with address extraction - BLOCK HERE
      // DO NOT close modal - keep it open for re-selection
      return; // EXIT IMMEDIATELY - do not continue
    }
    
    // Only proceed if validation passes - reverse geocode first
    let parts = { street: '', city: '', province: '', zip_code: '' };
    try {
      const rev = await Location.reverseGeocodeAsync({ latitude: latNum, longitude: lngNum });
      if (rev && rev.length > 0) {
        parts = extractFromRN(rev[0]);
        if (!parts.zip_code) {
          try {
            const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latNum}&lon=${lngNum}&zoom=18&addressdetails=1&accept-language=en`);
            const data = await res.json();
            const o = extractFromOSM(data);
            parts = { ...parts, ...Object.fromEntries(Object.entries(o).filter(([k,v]) => v)) };
          } catch {}
        }
      } else {
        try {
          const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latNum}&lon=${lngNum}&zoom=18&addressdetails=1&accept-language=en`);
          const data = await res.json();
          parts = extractFromOSM(data);
        } catch {}
      }
      if (!parts.zip_code) {
        try {
          const bdc = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latNum}&longitude=${lngNum}&localityLanguage=en`);
          const bdcData = await bdc.json();
          parts.zip_code = bdcData.postcode || bdcData.postcodeLocality || parts.zip_code;
        } catch {}
      }
    } catch {}

    // Final validation check AFTER reverse geocoding (safety net)
    // Validate again using the parsed coordinates to ensure nothing changed
    // This is CRITICAL - must validate again before saving anything
    const finalValidation = isWithinTuyBatangas(latNum, lngNum);
    
    if (!finalValidation) {
      Alert.alert(
        'Location Outside Service Area',
        `The selected location (${latNum.toFixed(6)}, ${lngNum.toFixed(6)}) is outside Tuy, Batangas service area. Please select a location within Tuy, Batangas.`,
        [{ text: 'OK' }]
      );
      // CRITICAL: Clear any partial state that might have been set
      setLocationCoords(null);
      setLocation('');
      setStreet('');
      // DO NOT close modal - keep it open for re-selection
      return; // Exit without saving anything
    }
    
    // ONLY reach here if BOTH validations passed
    // Triple-check one more time before saving (absolute safety)
    const ultimateCheck = isWithinTuyBatangas(latNum, lngNum);
    if (!ultimateCheck) {
      Alert.alert(
        'Location Outside Service Area',
        `The selected location is outside Tuy, Batangas service area. Please select a location within Tuy, Batangas.`,
        [{ text: 'OK' }]
      );
      // Clear all location data
      setLocationCoords(null);
      setLocation('');
      setStreet('');
      return;
    }
    
    // FINAL SAVE - Only happens if ALL validations pass
    // Save location data ONLY after all validations confirm it's within bounds
    setLocationCoords({ latitude: latNum, longitude: lngNum });
    
    // Update form fields with extracted data
    if (parts.street) setStreet(parts.street);
    
    const addressString = `${parts.street || ''}, ${city}, ${region}`.trim();
    setLocation(addressString || `${latNum.toFixed(6)}, ${lngNum.toFixed(6)}`);
    
    // Close modal and show success only after location is confirmed valid
    setMapPickerVisible(false);
    Alert.alert('Location Selected', 'Address details have been filled. Please verify and complete the form.');
  };

  const pickFile = async (setter) => {
    let result = await DocumentPicker.getDocumentAsync({ type: '*/*' });
    if (!result.canceled && result.assets && result.assets.length > 0) {
      setter(result.assets[0]);
    } else {
      setter(null);
    }
  };

  const getFileBase64 = async (file) => {
    if (!file || !file.uri) return null;
    try {
      // Use legacy FileSystem API with Base64 encoding
      return await FileSystem.readAsStringAsync(file.uri, { encoding: FileSystem.EncodingType.Base64 });
    } catch (error) {
      console.error('Error reading file as base64:', error);
      return null;
    }
  };

  const handleSubmit = async () => {
    if (isSubmitting) return; // Prevent double submission
    
    if (!agreeTerms || !agreePrivacy) {
      alert('You must agree to the Terms & Conditions and Privacy Policy.');
      return;
    }

    // User feedback if any required file is missing (first 3 are required, 4th is optional)
    if (!mayorsBusinessPermitFile || !sanitaryPermitFile || !dtiSecRegistrationFile) {
      alert('Please upload all required documents (Mayor / Business Permit, Sanitary Permit, and DTI / SEC Registration) before submitting.');
      return;
    }

    setIsSubmitting(true);

    try {
      // Read files as base64
      console.log('Reading files as base64...');
      const mayors_business_permit = await getFileBase64(mayorsBusinessPermitFile);
      const sanitary_permit = await getFileBase64(sanitaryPermitFile);
      const dti_business_name_registration = await getFileBase64(dtiSecRegistrationFile);
      const optional_certificate = optionalCertificateFile ? await getFileBase64(optionalCertificateFile) : null;
      
      if (!mayors_business_permit || !sanitary_permit || !dti_business_name_registration) {
        alert('Failed to read one or more certificate files. Please try again.');
        setIsSubmitting(false);
        return;
      }

      // Validate required fields before sending
      if (!street || street.trim() === '') {
        alert('Please enter your street address in Step 2.');
        setIsSubmitting(false);
        return;
      }

      // Validate location is within Tuy, Batangas - REQUIRED
      if (!locationCoords || locationCoords.latitude === null || locationCoords.latitude === undefined || 
          locationCoords.longitude === null || locationCoords.longitude === undefined) {
        Alert.alert(
          'Location Required',
          'Please select your location using "Pick Location on Map" or "Use My Location" to proceed with registration.',
          [{ text: 'OK' }]
        );
        setIsSubmitting(false);
        return;
      }

      const lat = parseFloat(locationCoords.latitude);
      const lng = parseFloat(locationCoords.longitude);

      // Double-check coordinates are valid numbers
      if (isNaN(lat) || isNaN(lng) || !isFinite(lat) || !isFinite(lng)) {
        Alert.alert(
          'Invalid Location',
          'Location coordinates are invalid. Please select your location again.',
          [{ text: 'OK' }]
        );
        setIsSubmitting(false);
        return;
      }

      // CRITICAL: Validate location is within Tuy, Batangas bounds - BLOCK if outside
      if (!isWithinTuyBatangas(lat, lng)) {
        Alert.alert(
          'Registration Restricted',
          `Registration is only available for locations in Tuy, Batangas.\n\nThe selected location (${lat.toFixed(6)}, ${lng.toFixed(6)}) is outside the service area.\n\nPlease select a location within Tuy, Batangas to continue.`,
          [{ text: 'OK' }]
        );
        setIsSubmitting(false);
        return;
      }
      
      // Final safety validation - triple check before sending to backend
      if (!isWithinTuyBatangas(lat, lng) || isNaN(lat) || isNaN(lng) || !isFinite(lat) || !isFinite(lng)) {
        Alert.alert(
          'Registration Blocked',
          'Location validation failed. Registration outside Tuy, Batangas is not allowed.',
          [{ text: 'OK' }]
        );
        setIsSubmitting(false);
        return;
      }


      // Build location string from street, city, region
      const locationString = `${street}, ${city}, ${region}`.trim();

      const payload = {
        business_name: businessName,
        owner_name: ownerName,
        contact_number: contactNumber,
        email: email,
        operating_hours: operatingHours,
        location: locationString, // Send as 'location' for backend
        street: street || '', // Also send street for fallback
        city: city,
        region: region,
        zip_code: '1000',
        latitude: String(lat), // Send as string
        longitude: String(lng), // Send as string
        username: username,
        password: password,
        mayors_business_permit,
        sanitary_permit,
        dti_business_name_registration,
        optional_certificate,
      };

      console.log('Distributor payload size:', JSON.stringify(payload).length, 'bytes'); // Debugging
      console.log('Sending request to:', `${API_BASE_URL}/distributor_signup.php`);

      const response = await fetch(`${API_BASE_URL}/distributor_signup.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const responseText = await response.text();
      console.log('Raw response:', responseText); // Debug raw response
      
      let result;
      try {
        result = JSON.parse(responseText);
      } catch (e) {
        console.error('Failed to parse JSON:', e);
        alert('Server returned invalid response. Please check the console for details.');
        setIsSubmitting(false);
        return;
      }

      if (result.success) {
        alert('Registration successful!');
        // After successful signup, go straight to Distributor dashboard
        if (result.distributor) {
        navigation.replace('DistributorDB', { distributor: result.distributor });
        } else {
          // Fallback: navigate to login if distributor data not returned
          alert('Registration successful! Please login.');
          navigation.navigate('DistributorLoginScreen');
        }
      } else {
        const errorMsg = result.error ? `${result.message}\nError: ${result.error}` : result.message;
        alert(errorMsg || 'Registration failed. Please check the console for details.');
        console.error('Registration error:', result);
      }
    } catch (error) {
      console.error('Submit error:', error);
      alert('An error occurred: ' + error.message + '\nPlease check the console for more details.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <View style={{ flex: 1 }}>
    <ScrollView contentContainerStyle={styles.container}>
      {/* Logo */}
      <View style={styles.logoContainer}>
        <Image source={require('../assets/Icon1.png')} style={styles.logo} resizeMode="contain" />
      </View>
      {/* Progress Bar */}
      <Text style={styles.progressLabel}>Progress Bar</Text>
      <View style={styles.progressBarBg}>
        <View style={[styles.progressBarFill, { width: step === 1 ? '25%' : step === 2 ? '50%' : step === 3 ? '75%' : '100%' }]} />
      </View>
      {step === 1 ? (
        <>
          {/* Business Information Form */}
          <Text style={styles.formTitle}>Business Information</Text>
          <View style={styles.formCard}>
            <TextInput
              style={styles.input}
              placeholder="Business Name *"
              placeholderTextColor="#aaa"
              value={businessName}
              onChangeText={setBusinessName}
            />
            <TextInput
              style={styles.input}
              placeholder="Owner's Name *"
              placeholderTextColor="#aaa"
              value={ownerName}
              onChangeText={setOwnerName}
            />
            <TextInput
              style={styles.input}
              placeholder="Contact Number *"
              placeholderTextColor="#aaa"
              value={contactNumber}
              onChangeText={setContactNumber}
              keyboardType="phone-pad"
            />
            <TextInput
              style={styles.input}
              placeholder="Email Address *"
              placeholderTextColor="#aaa"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
            />
            <TextInput
              style={styles.input}
              placeholder="Operating Hours *"
              placeholderTextColor="#aaa"
              value={operatingHours}
              onChangeText={setOperatingHours}
            />
          </View>
          {/* Next Button */}
          <TouchableOpacity
            style={[styles.nextButton, (!businessName || !ownerName || !contactNumber || !email || !operatingHours) ? { opacity: 0.5 } : {}]}
            onPress={() => setStep(2)}
            disabled={!businessName || !ownerName || !contactNumber || !email || !operatingHours}
          >
            <Text style={styles.nextButtonText}>Next</Text>
          </TouchableOpacity>
        </>
      ) : step === 2 ? (
        <>
          {/* Business Address Form */}
          <Text style={styles.formTitle}>Business Address (Tuy, Batangas Only)</Text>
          <View style={styles.restrictionNote}>
            <Text style={styles.restrictionText}>
              ⓘ This service is currently available only in Tuy, Batangas, CALABARZON (Region IV-A)
            </Text>
          </View>
          <View style={styles.formCard}>
            <TextInput
              style={styles.input}
              placeholder="Street and House Number *"
              placeholderTextColor="#aaa"
              value={street}
              onChangeText={setStreet}
            />
            <Text style={styles.inputLabel}>City * (Restricted to Tuy, Batangas)</Text>
            <View style={styles.pickerWrapper}>
              <Picker
                selectedValue={city}
                onValueChange={setCity}
                style={[styles.picker, { opacity: 0.7 }]}
                dropdownIconColor="#aaa"
                enabled={false}
              >
                <Picker.Item label="City *" value="" color="#aaa" />
                {cities.map((c) => (
                  <Picker.Item key={c} label={c} value={c} />
                ))}
              </Picker>
            </View>
            <Text style={styles.inputLabel}>Region * (Restricted to CALABARZON)</Text>
            <View style={styles.pickerWrapper}>
              <Picker
                selectedValue={region}
                onValueChange={setRegion}
                style={[styles.picker, { opacity: 0.7 }]}
                dropdownIconColor="#aaa"
                enabled={false}
              >
                <Picker.Item label="Region *" value="" color="#aaa" />
                {regions.map((r) => (
                  <Picker.Item key={r} label={r} value={r} />
                ))}
              </Picker>
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <TextInput
                style={[styles.input, { flex: 1 }]}
                placeholder="Choose Location Using Maps *"
                placeholderTextColor="#aaa"
                value={locationLoading ? 'Loading location...' : location}
                onChangeText={(text) => {
                  // Prevent manual editing - location can only be set via map picker
                  // Keep this read-only
                }}
                editable={false}
              />
              <TouchableOpacity style={styles.mapButton} onPress={getCurrentLocationAndSet}>
                <Text style={styles.mapButtonText}>Use My Location</Text>
              </TouchableOpacity>
            </View>
            <TouchableOpacity style={styles.pickMapButton} onPress={openMapPicker}>
              <Ionicons name="map" size={20} color="#3578C9" />
              <Text style={styles.pickMapButtonText}>Pick Location on Map</Text>
            </TouchableOpacity>
          </View>
          <View style={styles.buttonRow}>
            <TouchableOpacity style={styles.backButton} onPress={() => setStep(1)}>
              <Text style={styles.nextButtonText}>Back</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.nextButton} onPress={() => setStep(3)}>
              <Text style={styles.nextButtonText}>Next</Text>
            </TouchableOpacity>
          </View>
        </>
      ) : step === 3 ? (
        <>
          {/* Account Credentials Form */}
          <Text style={styles.formTitle}>Account Credentials</Text>
          <View style={styles.formCard}>
            <TextInput
              style={styles.input}
              placeholder="Username (Optional)"
              placeholderTextColor="#aaa"
              value={username}
              onChangeText={setUsername}
            />
            <View style={{ width: '100%', flexDirection: 'row', alignItems: 'center', marginBottom: 14 }}>
              <TextInput
                style={[styles.input, { flex: 1, paddingRight: 40 }]}
                placeholder="Password *"
                placeholderTextColor="#aaa"
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
              />
              <TouchableOpacity onPress={() => setShowPassword(!showPassword)} style={{ position: 'absolute', right: 16, height: '100%', justifyContent: 'center', alignItems: 'center' }}>
                <Ionicons name={showPassword ? 'eye' : 'eye-off'} size={22} color="#3578C9" />
              </TouchableOpacity>
            </View>
            <View style={{ width: '100%', flexDirection: 'row', alignItems: 'center', marginBottom: 14 }}>
              <TextInput
                style={[styles.input, { flex: 1, paddingRight: 40 }]}
                placeholder="Confirm Password *"
                placeholderTextColor="#aaa"
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry={!showConfirmPassword}
              />
              <TouchableOpacity onPress={() => setShowConfirmPassword(!showConfirmPassword)} style={{ position: 'absolute', right: 16, height: '100%', justifyContent: 'center', alignItems: 'center' }}>
                <Ionicons name={showConfirmPassword ? 'eye' : 'eye-off'} size={22} color="#3578C9" />
              </TouchableOpacity>
            </View>
          </View>
          <View style={styles.buttonRow}>
            <TouchableOpacity style={styles.backButton} onPress={() => setStep(2)}>
              <Text style={styles.nextButtonText}>Back</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.nextButton} onPress={() => setStep(4)}>
              <Text style={styles.nextButtonText}>Next</Text>
            </TouchableOpacity>
          </View>
        </>
      ) : (
        <>
          {/* Verification Documents Step */}
          <Text style={styles.formTitle}>Verification Documents</Text>
          <View style={styles.formCard}>
            <View style={styles.fileRow}>
              <Text style={styles.fileLabel}>Mayor / Business Permit *</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <TouchableOpacity
                  style={[styles.fileButton, mayorsBusinessPermitFile ? { opacity: 0.5 } : {}]}
                  onPress={() => pickFile(setMayorsBusinessPermitFile)}
                  disabled={!!mayorsBusinessPermitFile}
                  pointerEvents={mayorsBusinessPermitFile ? 'none' : 'auto'}
                >
                  <Text style={styles.fileButtonText}>{mayorsBusinessPermitFile ? 'File Chosen' : 'Choose File'}</Text>
                </TouchableOpacity>
                <Text style={styles.fileProgress}>{mayorsBusinessPermitFile ? '1/1' : '0/1'}</Text>
                {mayorsBusinessPermitFile && (
                  <TouchableOpacity style={styles.removeFileButton} onPress={() => setMayorsBusinessPermitFile(null)}>
                    <Text style={styles.removeFileButtonText}>Remove</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
            <View style={styles.fileRow}>
              <Text style={styles.fileLabel}>Sanitary Permit *</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <TouchableOpacity
                  style={[styles.fileButton, sanitaryPermitFile ? { opacity: 0.5 } : {}]}
                  onPress={() => pickFile(setSanitaryPermitFile)}
                  disabled={!!sanitaryPermitFile}
                  pointerEvents={sanitaryPermitFile ? 'none' : 'auto'}
                >
                  <Text style={styles.fileButtonText}>{sanitaryPermitFile ? 'File Chosen' : 'Choose File'}</Text>
                </TouchableOpacity>
                <Text style={styles.fileProgress}>{sanitaryPermitFile ? '1/1' : '0/1'}</Text>
                {sanitaryPermitFile && (
                  <TouchableOpacity style={styles.removeFileButton} onPress={() => setSanitaryPermitFile(null)}>
                    <Text style={styles.removeFileButtonText}>Remove</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
            <View style={styles.fileRow}>
              <Text style={styles.fileLabel}>DTI / SEC Registration *</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <TouchableOpacity
                  style={[styles.fileButton, dtiSecRegistrationFile ? { opacity: 0.5 } : {}]}
                  onPress={() => pickFile(setDtiSecRegistrationFile)}
                  disabled={!!dtiSecRegistrationFile}
                  pointerEvents={dtiSecRegistrationFile ? 'none' : 'auto'}
                >
                  <Text style={styles.fileButtonText}>{dtiSecRegistrationFile ? 'File Chosen' : 'Choose File'}</Text>
                </TouchableOpacity>
                <Text style={styles.fileProgress}>{dtiSecRegistrationFile ? '1/1' : '0/1'}</Text>
                {dtiSecRegistrationFile && (
                  <TouchableOpacity style={styles.removeFileButton} onPress={() => setDtiSecRegistrationFile(null)}>
                    <Text style={styles.removeFileButtonText}>Remove</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
            <View style={styles.fileRow}>
              <Text style={styles.fileLabel}>Optional / Additional Certificate</Text>
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <TouchableOpacity
                  style={[styles.fileButton, optionalCertificateFile ? { opacity: 0.5 } : {}]}
                  onPress={() => pickFile(setOptionalCertificateFile)}
                  disabled={!!optionalCertificateFile}
                  pointerEvents={optionalCertificateFile ? 'none' : 'auto'}
                >
                  <Text style={styles.fileButtonText}>{optionalCertificateFile ? 'File Chosen' : 'Choose File'}</Text>
                </TouchableOpacity>
                <Text style={styles.fileProgress}>{optionalCertificateFile ? '1/1' : '0/1'}</Text>
                {optionalCertificateFile && (
                  <TouchableOpacity style={styles.removeFileButton} onPress={() => setOptionalCertificateFile(null)}>
                    <Text style={styles.removeFileButtonText}>Remove</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>
          </View>
          <View style={styles.checkboxRow}>
            <CheckBox
              isChecked={agreeTerms}
              onClick={() => setAgreeTerms(!agreeTerms)}
              checkBoxColor="#3FE0E8"
            />
            <Text style={styles.checkboxLabel}>Terms & Conditions Agreement</Text>
          </View>
          <View style={styles.checkboxRow}>
            <CheckBox
              isChecked={agreePrivacy}
              onClick={() => setAgreePrivacy(!agreePrivacy)}
              checkBoxColor="#3FE0E8"
            />
            <Text style={styles.checkboxLabel}>Privacy Policy Agreement</Text>
          </View>
          <View style={styles.buttonRow}>
            <TouchableOpacity style={styles.backButton} onPress={() => setStep(3)}>
              <Text style={styles.nextButtonText}>Back</Text>
            </TouchableOpacity>
            <TouchableOpacity 
              style={[styles.nextButton, isSubmitting && { opacity: 0.6 }]} 
              onPress={handleSubmit}
              disabled={isSubmitting}
            >
              <Text style={styles.nextButtonText}>
                {isSubmitting ? 'Submitting...' : 'Finish'}
              </Text>
            </TouchableOpacity>
          </View>
        </>
      )}
    </ScrollView>
    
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
                  onDragEnd={(e) => {
                    const newCoord = e.nativeEvent.coordinate;
                    // Validate location immediately when marker is dragged
                    if (!isWithinTuyBatangas(newCoord.latitude, newCoord.longitude)) {
                      Alert.alert(
                        'Location Outside Service Area',
                        'The dragged location is outside Tuy, Batangas. Please drag the marker back within the service area.',
                        [{ text: 'OK' }]
                      );
                      // Reset marker to Tuy, Batangas center
                      const tuyCenter = { latitude: 14.0181, longitude: 120.7271 };
                      setPickedCoords(tuyCenter);
                    } else {
                      setPickedCoords(newCoord);
                    }
                  }}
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
    backgroundColor: '#fff',
    alignItems: 'center',
    paddingTop: 40,
    paddingHorizontal: 16,
  },
  logoContainer: {
    alignItems: 'flex-start',
    width: '100%',
    marginBottom: 18,
  },
  logo: {
    width: 110,
    height: 50,
  },
  progressLabel: {
    fontSize: 16,
    color: '#222',
    marginBottom: 6,
    alignSelf: 'flex-start',
    marginLeft: 2,
  },
  progressBarBg: {
    width: '100%',
    maxWidth: CARD_MAX_WIDTH,
    height: 10,
    backgroundColor: '#ccc',
    borderRadius: 8,
    marginBottom: 28,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#3FE0E8',
    borderRadius: 8,
  },
  formTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#222',
    marginBottom: 18,
    alignSelf: 'flex-start',
  },
  formCard: {
    width: '100%',
    maxWidth: CARD_MAX_WIDTH,
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 10,
    marginBottom: 30,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
  },
  input: {
    width: '100%',
    backgroundColor: '#F7F7F7',
    borderRadius: 8,
    paddingVertical: 12,
    paddingHorizontal: 14,
    fontSize: 16,
    marginBottom: 14,
    color: '#222',
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
    elevation: 1,
  },
  pickerWrapper: {
    width: '100%',
    backgroundColor: '#F7F7F7',
    borderRadius: 8,
    marginBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#e0e0e0',
    overflow: 'hidden',
  },
  picker: {
    width: '100%',
    color: '#222',
    backgroundColor: 'transparent',
  },
  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    maxWidth: CARD_MAX_WIDTH,
    marginTop: 10,
  },
  nextButton: {
    backgroundColor: '#3FE0E8',
    borderRadius: 8,
    paddingVertical: 13,
    paddingHorizontal: 60,
    alignSelf: 'center',
    elevation: 2,
    marginTop: 10,
  },
  backButton: {
    backgroundColor: '#3FE0E8',
    borderRadius: 8,
    paddingVertical: 13,
    paddingHorizontal: 60,
    alignSelf: 'center',
    elevation: 2,
    marginTop: 10,
  },
  nextButtonText: {
    color: '#fff',
    fontSize: 17,
    fontWeight: 'bold',
    letterSpacing: 0.2,
    textAlign: 'center',
  },
  mapButton: {
    backgroundColor: '#3FE0E8',
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginLeft: 8,
    elevation: 2,
  },
  mapButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 13,
  },
  fileRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  fileLabel: {
    fontSize: 16,
    color: '#222',
  },
  fileButton: {
    backgroundColor: '#3FE0E8',
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  fileButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 13,
  },
  fileProgress: {
    fontSize: 14,
    color: '#3578C9',
    marginLeft: 8,
    fontWeight: 'bold',
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  checkboxLabel: {
    fontSize: 16,
    color: '#222',
    marginLeft: 10,
  },
  removeFileButton: {
    backgroundColor: '#ff3b30',
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    marginLeft: 8,
  },
  removeFileButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 12,
  },
  inputLabel: {
    fontSize: 14,
    color: '#555',
    marginBottom: 6,
    marginTop: 10,
    alignSelf: 'flex-start',
  },
  restrictionNote: {
    width: '100%',
    maxWidth: CARD_MAX_WIDTH,
    backgroundColor: '#f0f0f0',
    borderRadius: 8,
    padding: 10,
    marginBottom: 10,
    alignSelf: 'flex-start',
  },
  restrictionText: {
    fontSize: 14,
    color: '#555',
    textAlign: 'center',
  },
  pickMapButton: {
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
  pickMapButtonText: {
    color: '#3578C9',
    fontSize: 16,
    fontWeight: '600',
    marginLeft: 8,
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
});
