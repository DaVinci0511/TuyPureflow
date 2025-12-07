import React, { useState } from 'react';
import { View, Text, TextInput, StyleSheet, TouchableOpacity, Image, useWindowDimensions, Alert, ActivityIndicator, Modal } from 'react-native';
import * as Location from 'expo-location';
import { useNavigation } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import MapView, { Marker } from 'react-native-maps';
import { API_BASE_URL } from '../config/api';

export default function ConsumerSignUp({ navigation: propNavigation }) {
  const navigation = propNavigation || useNavigation();
  const { width } = useWindowDimensions();
  const CARD_WIDTH = width > 400 ? 360 : width - 32;
  const [step, setStep] = useState(1);
  // Step 1 fields
  const [fullName, setFullName] = useState('');
  const [contact, setContact] = useState('');
  const [email, setEmail] = useState('');
  // Step 2 fields
  const [street, setStreet] = useState('');
  const [barangay, setBarangay] = useState('');
  const [zipCode, setZipCode] = useState('');
  const [location, setLocation] = useState('');
  const [loadingLocation, setLoadingLocation] = useState(false);
  const [locationCoords, setLocationCoords] = useState(null);
  
  // Map picker state
  const [mapPickerVisible, setMapPickerVisible] = useState(false);
  const [mapRegion, setMapRegion] = useState(null);
  const [pickedCoords, setPickedCoords] = useState(null);
  const [isMapInitializing, setIsMapInitializing] = useState(false);
  // Step 3 fields
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [agreeTerms, setAgreeTerms] = useState(false);
  const [agreePrivacy, setAgreePrivacy] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // Progress bar width by step
  let progressWidth = '33%';
  if (step === 2) progressWidth = '66%';
  if (step === 3) progressWidth = '100%';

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

  // Always try to get location, don't ask for permission
  const handleChooseLocation = async () => {
    setLoadingLocation(true);
    try {
      let loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest });
      const lat = loc.coords.latitude;
      const lng = loc.coords.longitude;
      
      // CRITICAL: Validate location is within Tuy, Batangas BEFORE saving
      const latNum = parseFloat(lat);
      const lngNum = parseFloat(lng);
      
      if (isNaN(latNum) || isNaN(lngNum) || !isFinite(latNum) || !isFinite(lngNum)) {
        setLoadingLocation(false);
        Alert.alert('Error', 'Invalid location coordinates. Please try again or use "Pick Location on Map".');
        // Clear any existing location data
        setLocationCoords(null);
        setLocation('');
        setStreet('');
        setBarangay('');
        return;
      }
      
      // Validate location is within Tuy, Batangas
      if (!isWithinTuyBatangas(latNum, lngNum)) {
        setLoadingLocation(false);
        Alert.alert(
          'Location Outside Service Area',
          `Registration is only available for locations in Tuy, Batangas.\n\nYour current location (${latNum.toFixed(6)}, ${lngNum.toFixed(6)}) is outside the service area.\n\nPlease use "Pick Location on Map" to select a location within Tuy, Batangas.`,
          [{ text: 'OK' }]
        );
        // CRITICAL: Clear any existing location data to prevent saving invalid location
        setLocationCoords(null);
        setLocation('');
        setStreet('');
        setBarangay('');
        return; // Exit without saving
      }
      
      // Only save location if validation passes
      setLocationCoords({
        latitude: latNum,
        longitude: lngNum,
      });
      
      let addressArr = await Location.reverseGeocodeAsync({ latitude: latNum, longitude: lngNum });
      if (addressArr && addressArr.length > 0) {
        const addr = addressArr[0];
        const formatted = `${addr.street || ''} ${addr.name || ''}, ${addr.subregion || ''}, ${addr.region || ''}, ${addr.country || ''}`.replace(/ +/g, ' ').trim();
        setLocation(formatted);
        
        // Update street and barangay if available
        if (addr.street) {
          setStreet(addr.street);
        }
        if (addr.subregion || addr.district) {
          setBarangay(addr.subregion || addr.district);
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
        setBarangay('');
      }
    } catch (e) {
      setLocation('Unable to fetch location');
      // Clear location data on error
      setLocationCoords(null);
      setLocation('');
      setStreet('');
      setBarangay('');
    }
    setLoadingLocation(false);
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
    barangay: r.subregion || r.district || '',
  });

  // Extract address from OpenStreetMap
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
      setBarangay('');
      // DO NOT proceed with address extraction - BLOCK HERE
      // DO NOT close modal - keep it open for re-selection
      return; // EXIT IMMEDIATELY - do not continue
    }
    
    // Only proceed if validation passes - reverse geocode first
    let parts = { street: '', city: '', province: '', zip_code: '', barangay: '' };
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
      setBarangay('');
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
      setBarangay('');
      return;
    }
    
    // FINAL SAVE - Only happens if ALL validations pass
    // Save location data ONLY after all validations confirm it's within bounds
    setLocationCoords({ latitude: latNum, longitude: lngNum });
    
    // Update form fields with extracted data
    if (parts.street) setStreet(parts.street);
    if (parts.barangay) setBarangay(parts.barangay);
    if (parts.zip_code) setZipCode(parts.zip_code);
    
    const addressString = `${parts.street || ''}, ${parts.barangay || ''}, Tuy, Batangas`.trim();
    setLocation(addressString || `${latNum.toFixed(6)}, ${lngNum.toFixed(6)}`);
    
    // Close modal and show success only after location is confirmed valid
    setMapPickerVisible(false);
    Alert.alert('Location Selected', 'Address details have been filled. Please verify and complete the form.');
  };

  const handleSignUp = async () => {
    // Validate all fields
    if (!fullName || !contact || !email || !street || !barangay || !zipCode || !location || !password) {
      Alert.alert('Missing Information', 'Please fill out all required fields (*).');
      return;
    }
    
    // Note: region is set to default value (Batangas) since service is only available in Tuy, Batangas
    if (password !== confirmPassword) {
      Alert.alert('Password Mismatch', 'The passwords you entered do not match.');
      return;
    }
    if (!agreeTerms || !agreePrivacy) {
      Alert.alert('Agreement Required', 'You must agree to the Terms & Conditions and Privacy Policy.');
      return;
    }

    // Validate location coordinates are required - must be set via map picker
    if (!locationCoords || locationCoords.latitude === null || locationCoords.latitude === undefined || 
        locationCoords.longitude === null || locationCoords.longitude === undefined) {
      Alert.alert(
        'Location Required',
        'Please select your location using "Pick Location on Map" or "Use Current Location" to proceed with registration.',
        [{ text: 'OK' }]
      );
      return;
    }

    // Parse lat/lng from locationCoords (preferred) or fallback to location string
    let latitude = parseFloat(locationCoords.latitude);
    let longitude = parseFloat(locationCoords.longitude);
    
    // If locationCoords didn't work, try parsing from location string as fallback
    if (isNaN(latitude) || isNaN(longitude)) {
    const latLngMatch = location.match(/^([-+]?\d*\.?\d+),\s*([-+]?\d*\.?\d+)$/);
    if (latLngMatch) {
        latitude = parseFloat(latLngMatch[1]);
        longitude = parseFloat(latLngMatch[2]);
      }
    }

    // Validate coordinates are valid numbers
    if (isNaN(latitude) || isNaN(longitude)) {
      Alert.alert(
        'Invalid Location',
        'Location coordinates are invalid. Please select your location again using the map picker.',
        [{ text: 'OK' }]
      );
      return;
    }

    // Validate location is within Tuy, Batangas bounds
    if (!isWithinTuyBatangas(latitude, longitude)) {
      Alert.alert(
        'Registration Restricted',
        `Registration is only available for locations in Tuy, Batangas. The selected location (${latitude.toFixed(6)}, ${longitude.toFixed(6)}) is outside the service area. Please select a location within Tuy, Batangas.`,
        [{ text: 'OK' }]
      );
      setIsSubmitting(false);
      return;
    }

    const latitudeToSend = String(latitude);
    const longitudeToSend = String(longitude);

    setIsSubmitting(true);

    try {
              const response = await fetch(`${API_BASE_URL}/consumer_signup.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          full_name: fullName,
          name: fullName, // fallback
          email: email,
          contact_number: contact,
          phone: contact, // fallback
          password: password,
          street: street,
          barangay: barangay,
          region: 'Batangas', // Default region since service is in Tuy, Batangas
          zip_code: zipCode,
          latitude: latitudeToSend,
          longitude: longitudeToSend,
        }),
      });

      const result = await response.json();
      console.log('Signup response:', result);

      if (result.success) {
        Alert.alert(
          'Success!', 
          'Your account has been created successfully! You can now log in.',
          [
            {
              text: 'OK',
              onPress: () => navigation.navigate('ConsumerLogin')
            }
          ]
        );
      } else {
        Alert.alert('Sign Up Failed', result.message || 'An unknown error occurred. Please try again.');
      }
    } catch (error) {
      console.log('Signup error:', error);
      Alert.alert('Network Error', 'Unable to connect to the server. Please check your connection and try again.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <View style={styles.bg}>
      <View style={styles.logoBar}>
        <Image source={require('../assets/Icon1.png')} style={styles.logo} resizeMode="contain" />
      </View>
      <View style={styles.progressBarContainer}>
        <View style={styles.progressBarBg}>
          <View style={[styles.progressBarFill, { width: progressWidth }]} />
        </View>
      </View>
      <View style={[styles.card, { width: CARD_WIDTH }]}>
        {step === 1 ? (
          <>
            <Text style={styles.sectionTitle}>Personal Information</Text>
            <TextInput
              style={styles.input}
              placeholder="Full Name (Last Name, First Name Middle Initial) *"
              placeholderTextColor="#aaa"
              value={fullName}
              onChangeText={setFullName}
            />
            <TextInput
              style={styles.input}
              placeholder="Contact Number *"
              placeholderTextColor="#aaa"
              value={contact}
              onChangeText={setContact}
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
            <TouchableOpacity style={styles.nextButton} onPress={() => setStep(2)}>
              <Text style={styles.nextButtonText}>Next</Text>
            </TouchableOpacity>
          </>
        ) : step === 2 ? (
          <>
            <Text style={styles.sectionTitle}>Delivery Address</Text>
            <Text style={styles.sectionNote}>
              ⓘ Service available in Tuy, Batangas area only
            </Text>
            <TextInput
              style={styles.input}
              placeholder="Street and House Number *"
              placeholderTextColor="#aaa"
              value={street}
              onChangeText={setStreet}
            />
            <TextInput
              style={styles.input}
              placeholder="Barangay *"
              placeholderTextColor="#aaa"
              value={barangay}
              onChangeText={setBarangay}
            />
            <TextInput
              style={styles.input}
              placeholder="Zip Code *"
              placeholderTextColor="#aaa"
              value={zipCode}
              onChangeText={setZipCode}
            />
            <View style={styles.mapInputRow}>
              <TextInput
                style={[styles.input, { flex: 1, marginBottom: 0 }]}
                placeholder="Choose Location in Tuy Area *"
                placeholderTextColor="#aaa"
                value={location}
                onChangeText={setLocation}
                editable={false}
              />
              <TouchableOpacity style={styles.mapIconButton} onPress={handleChooseLocation} disabled={loadingLocation}>
                {loadingLocation ? (
                  <ActivityIndicator size="small" color="#3FE0E8" />
                ) : (
                  <Image source={require('../assets/Google.png')} style={styles.mapIcon} />
                )}
              </TouchableOpacity>
            </View>
            <TouchableOpacity style={styles.pickMapButton} onPress={openMapPicker}>
              <Ionicons name="map" size={20} color="#3FE0E8" />
              <Text style={styles.pickMapButtonText}>Pick Location on Map</Text>
            </TouchableOpacity>
            <View style={styles.buttonRow}>
              <TouchableOpacity style={styles.backButton} onPress={() => setStep(1)}>
                <Text style={styles.backButtonText}>Back</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.nextButton} onPress={() => setStep(3)}>
                <Text style={styles.nextButtonText}>Next</Text>
              </TouchableOpacity>
            </View>
          </>
        ) : (
          <>
            <Text style={styles.sectionTitle}>Account Credentials</Text>
            <Text style={styles.sectionNote}>
              ⓘ Profile picture can be added later in your account settings
            </Text>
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
              <TouchableOpacity style={styles.checkboxRow} onPress={() => setAgreeTerms(!agreeTerms)}>
                <View style={[styles.checkbox, agreeTerms && styles.checkboxChecked]} />
                <Text style={styles.checkboxLabel}>Terms & Conditions Agreement</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.checkboxRow} onPress={() => setAgreePrivacy(!agreePrivacy)}>
                <View style={[styles.checkbox, agreePrivacy && styles.checkboxChecked]} />
                <Text style={styles.checkboxLabel}>Privacy Policy Agreement</Text>
              </TouchableOpacity>
              <View style={styles.buttonRow}>
                <TouchableOpacity style={styles.backButton} onPress={() => setStep(2)}>
                  <Text style={styles.backButtonText}>Back</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={[styles.nextButton, { backgroundColor: '#3FE0E8' }, isSubmitting && styles.disabledButton]}
                  onPress={handleSignUp}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? (
                    <Text style={styles.nextButtonText}>Creating Account...</Text>
                  ) : (
                    <Text style={styles.nextButtonText}>Finish</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </>
        )}
      </View>
      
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
                <ActivityIndicator size="large" color="#3FE0E8" />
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
  bg: {
    flex: 1,
    backgroundColor: '#fff',
    alignItems: 'center',
    paddingTop: 30,
  },
  logoBar: {
    width: '100%',
    alignItems: 'flex-start',
    paddingLeft: 18,
    marginBottom: 18,
  },
  logo: {
    width: 110,
    height: 50,
  },
  progressBarContainer: {
    width: '100%',
    maxWidth: 600,
    alignSelf: 'center',
    marginBottom: 30,
    paddingHorizontal: 18,
  },
  progressBarBg: {
    width: '100%',
    height: 10,
    backgroundColor: '#ccc',
    borderRadius: 8,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    backgroundColor: '#3FE0E8',
    borderRadius: 8,
  },
  card: {
    backgroundColor: '#fafbfc',
    borderRadius: 18,
    padding: 24,
    alignItems: 'center',
    elevation: 2,
    shadowColor: '#3578C9',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.10,
    shadowRadius: 8,
  },
  sectionTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#222',
    marginBottom: 18,
    alignSelf: 'flex-start',
  },
  input: {
    width: '100%',
    backgroundColor: '#f4f7fb',
    borderRadius: 8,
    paddingVertical: 13,
    paddingHorizontal: 16,
    fontSize: 16,
    marginBottom: 14,
    color: '#222',
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },
  disabledInput: {
    backgroundColor: '#e0e0e0', // Gray out the input
    color: '#666', // Darker text for disabled state
    cursor: 'not-allowed', // Visual hint for disabled state
  },
  mapInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    marginBottom: 14,
  },
  mapIconButton: {
    marginLeft: -38,
    padding: 8,
    zIndex: 2,
  },
  mapIcon: {
    width: 28,
    height: 28,
    resizeMode: 'contain',
  },
  buttonRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
    marginTop: 10,
    alignItems: 'center',
  },
  backButton: {
    width: 140,
    height: 48,
    backgroundColor: '#3FE0E8',
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 2,
  },
  backButtonText: {
    color: '#fff',
    fontSize: 17,
    fontWeight: 'bold',
    letterSpacing: 0.2,
  },
  nextButton: {
    width: 140,
    height: 48,
    backgroundColor: '#3FE0E8',
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 2,
  },
  nextButtonText: {
    color: '#fff',
    fontSize: 17,
    fontWeight: 'bold',
    letterSpacing: 0.2,
  },
  checkboxRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
    width: '100%',
  },
  checkbox: {
    width: 22,
    height: 22,
    borderWidth: 1.5,
    borderColor: '#222',
    borderRadius: 4,
    marginRight: 12,
    backgroundColor: '#fff',
  },
  checkboxChecked: {
    backgroundColor: '#3FE0E8',
    borderColor: '#3FE0E8',
  },
  checkboxLabel: {
    fontSize: 16,
    color: '#222',
  },
  disabledButton: {
    backgroundColor: '#ccc',
    opacity: 0.7,
  },
  sectionNote: {
    fontSize: 14,
    color: '#666',
    marginBottom: 18,
    alignSelf: 'flex-start',
    paddingHorizontal: 4,
  },
  formCard: {
    width: '100%',
    backgroundColor: '#f4f7fb',
    borderRadius: 12,
    padding: 20,
    marginBottom: 18,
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
    borderColor: '#3FE0E8',
  },
  pickMapButtonText: {
    color: '#3FE0E8',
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
    color: '#3FE0E8',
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
    backgroundColor: '#3FE0E8',
  },
  mapButtonConfirmText: {
    color: '#fff',
    fontWeight: '600',
  },
}); 