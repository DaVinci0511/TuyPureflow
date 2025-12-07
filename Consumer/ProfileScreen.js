import React, { useState, useEffect } from 'react';
import { View, Text, TextInput, TouchableOpacity, StyleSheet, ScrollView, useWindowDimensions, Alert, ActivityIndicator, Image, Modal, Platform, Pressable, Animated, Easing, Dimensions } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { API_BASE_URL } from '../config/api';
import { useFocusEffect } from '@react-navigation/native';
import * as Location from 'expo-location';
import MapView, { Marker } from 'react-native-maps';

function ProfileForm({ navigation, route, onOpenDrawer }) {
  const { width } = useWindowDimensions();
  const isMobile = width < 600;
  const consumer_id = route?.params?.consumer_id;
  const [loading, setLoading] = useState(true);
  const [userName, setUserName] = useState('');
  const [fullName, setFullName] = useState('');
  const [contactNumber, setContactNumber] = useState('');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState('');
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [profilePic, setProfilePic] = useState(null);
  const [profilePicTimestamp, setProfilePicTimestamp] = useState(Date.now());
  const [uploading, setUploading] = useState(false);
  const [addressParts, setAddressParts] = useState({ street: '', city: '', province: '', zip_code: '', latitude: null, longitude: null });
  const [readableAddress, setReadableAddress] = useState('');
  const [mapPickerVisible, setMapPickerVisible] = useState(false);
  const [mapRegion, setMapRegion] = useState(null);
  const [pickedCoords, setPickedCoords] = useState(null);
  const [isMapInitializing, setIsMapInitializing] = useState(false);
  const [zipOverride, setZipOverride] = useState('');

  // Debug profilePic state changes
  useEffect(() => {
    console.log('ProfilePic state changed:', profilePic);
  }, [profilePic]);

  // Refresh profile data when screen comes into focus
  useFocusEffect(
    React.useCallback(() => {
      console.log('ProfileScreen: Screen focused, refreshing profile data');
      if (consumer_id) {
        // Refetch profile data to get latest profile picture
        const refreshProfile = async () => {
          try {
            const response = await fetch(`${API_BASE_URL}/get_consumer_profile.php?consumer_id=${consumer_id}`);
            if (response.ok) {
              const text = await response.text();
              if (text && text.trim()) {
                const data = JSON.parse(text.trim());
                if (data.success && data.user) {
                  // Update profile picture if available
                  if (data.user.profile_pic && (data.user.profile_pic.startsWith('data:image/') || data.user.profile_pic_base64)) {
                    const picUri = data.user.profile_pic.startsWith('data:image/') 
                      ? data.user.profile_pic 
                      : (data.user.profile_pic_base64 ? `data:image/jpeg;base64,${data.user.profile_pic_base64}` : null);
                    setProfilePic(picUri);
        setProfilePicTimestamp(Date.now());
      }
                }
              }
            }
          } catch (error) {
            console.error('Error refreshing profile:', error);
          }
        };
        refreshProfile();
      }
    }, [consumer_id])
  );

  useEffect(() => {
    console.log('ProfileScreen useEffect triggered with consumer_id:', consumer_id);
    if (!consumer_id) {
      setError('No user found. Please log in again.');
      setLoading(false);
      return;
    }
    
    const fetchProfile = async () => {
      setLoading(true);
      try {
        console.log('ProfileScreen: Fetching profile for consumer_id:', consumer_id);
        const response = await fetch(`${API_BASE_URL}/get_consumer_profile.php?consumer_id=${consumer_id}`);
        
        if (!response.ok) {
          throw new Error(`HTTP error! status: ${response.status}`);
        }
        
        const text = await response.text();
        
        if (!text || text.trim() === '') {
          console.error('ProfileScreen: Empty response from server');
          setError('Error: Empty response from server');
          setLoading(false);
          return;
        }
        
        let data;
        try {
          data = JSON.parse(text.trim());
        } catch (e) {
          console.error('ProfileScreen: Invalid JSON response:', text.substring(0, 200));
          console.error('ProfileScreen: Parse error:', e.message);
          throw new Error('Invalid response from server');
        }
        console.log('ProfileScreen profile data received:', data);
        
        if (data.success && data.user) {
          setUserName(data.user.name || data.user.full_name || '');
          setFullName(data.user.full_name || data.user.name || '');
          setContactNumber(data.user.contact_number || data.user.phone || '');
          console.log('ProfileScreen: Profile pic from backend:', data.user.profile_pic);
          // Handle profile_pic - it can be a data URI (base64) or null
          if (data.user.profile_pic && (data.user.profile_pic.startsWith('data:image/') || data.user.profile_pic_base64)) {
            // Use base64 data URI directly if available, or construct from profile_pic_base64
            const picUri = data.user.profile_pic.startsWith('data:image/') 
              ? data.user.profile_pic 
              : (data.user.profile_pic_base64 ? `data:image/jpeg;base64,${data.user.profile_pic_base64}` : null);
            setProfilePic(picUri);
          } else {
            setProfilePic(null);
          }
          setProfilePicTimestamp(Date.now());
          if (data.user.address) {
            const a = data.user.address;
            const parts = {
              street: a.street || '',
              city: a.city || '',
              province: a.region || a.province || '',
              zip_code: a.zip_code || '',
              latitude: a.latitude ? parseFloat(a.latitude) : null,
              longitude: a.longitude ? parseFloat(a.longitude) : null,
            };
            setAddressParts(parts);
            const line = [parts.street, parts.city, parts.province, parts.zip_code].filter(Boolean).join(', ');
            setReadableAddress(line);
          }
        } else {
          setError(data.message || 'Failed to fetch user info.');
        }
      } catch (error) {
        console.error('ProfileScreen: Error fetching profile:', error);
        setError('Error: Failed to fetch user info. ' + (error.message || ''));
      } finally {
        setLoading(false);
      }
    };
    
    fetchProfile();
  }, [consumer_id]);

  const handleImagePicker = async () => {
    try {
      const permissionResult = await ImagePicker.requestMediaLibraryPermissionsAsync();
      
      if (permissionResult.granted === false) {
        Alert.alert('Permission Required', 'Permission to access camera roll is required!');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaType?.Images || ImagePicker.MediaTypeOptions?.Images || 'images',
        allowsEditing: true,
        aspect: [1, 1],
        quality: 0.8,
      });

      if (!result.canceled && result.assets[0]) {
        await uploadProfilePicture(result.assets[0].uri);
      }
    } catch (error) {
      Alert.alert('Error', 'Failed to pick image');
    }
  };

  const openMapPicker = async () => {
    try {
      setIsMapInitializing(true);
      let center = null;
      if (addressParts.latitude && addressParts.longitude) {
        center = { latitude: addressParts.latitude, longitude: addressParts.longitude };
      } else {
        const perm = await Location.requestForegroundPermissionsAsync();
        if (perm.status === 'granted') {
          const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced });
          center = { latitude: loc.coords.latitude, longitude: loc.coords.longitude };
        }
      }
      if (!center) center = { latitude: 14.5995, longitude: 120.9842 };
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
  });

  const extractFromOSM = (data) => {
    const a = data?.address || {};
    return {
      street: a.road || a.suburb || a.village || '',
      city: a.city || a.town || a.municipality || a.county || '',
      province: a.state || a.region || a.province || '',
      zip_code: a.postcode || '',
    };
  };

  const confirmMapPick = async () => {
    if (!pickedCoords) { setMapPickerVisible(false); return; }
    const { latitude, longitude } = pickedCoords;
    let parts = { street: '', city: '', province: '', zip_code: '' };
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

    // Update backend
    try {
      const resp = await fetch(`${API_BASE_URL}/update_consumer_address.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          consumer_id,
          street: parts.street,
          city: parts.city,
          region: parts.province,
          province: parts.province, // fallback
          zip_code: (parts.zip_code && parts.zip_code.trim()) ? parts.zip_code.trim() : zipOverride.trim(),
          latitude,
          longitude,
        })
      });
      const text = await resp.text();
      let json;
      try { 
        json = (text && text.trim()) ? JSON.parse(text.trim()) : {}; 
      } catch (e) { 
        console.error('ProfileScreen: Invalid JSON response for address update:', text?.slice(0, 200));
        json = { success: false, error: 'Invalid JSON', details: text?.slice(0,120) }; 
      }
      if (!json.success) {
        Alert.alert('Warning', (json.error || 'Failed to save address') + (json.details ? `\n${json.details}` : ''));
      }
    } catch (e) { Alert.alert('Network Error', 'Could not update address'); }

    setAddressParts({ ...parts, latitude, longitude });
    const line = [parts.street, parts.city, parts.province, parts.zip_code].filter(Boolean).join(', ');
    setReadableAddress(line);
    setMapPickerVisible(false);
    setZipOverride('');
    Alert.alert('Address Updated', line || 'Location updated');
  };

  const uploadProfilePicture = async (imageUri) => {
    if (!consumer_id) return;
    
    setUploading(true);
    try {
      const formData = new FormData();
      formData.append('consumer_id', consumer_id);
      formData.append('file', {
        uri: imageUri,
        type: 'image/jpeg',
        name: 'profile.jpg',
      });

      const response = await fetch(`${API_BASE_URL}/upload_profile_pic.php`, {
        method: 'POST',
        body: formData,
        headers: {
          'Content-Type': 'multipart/form-data',
        },
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const text = await response.text();
      
      if (!text || text.trim() === '') {
        throw new Error('Empty response from server');
      }

      let result;
      try {
        result = JSON.parse(text.trim());
      } catch (e) {
        console.error('ProfileScreen: Invalid JSON response from upload:', text.substring(0, 200));
        console.error('ProfileScreen: Parse error:', e.message);
        throw new Error('Invalid response from server');
      }
      
      if (result.success) {
        // Handle response - backend returns profile_pic_base64, construct data URI
        if (result.profile_pic_base64) {
          setProfilePic(`data:image/jpeg;base64,${result.profile_pic_base64}`);
        } else if (result.profile_pic && result.profile_pic.startsWith('data:image/')) {
        setProfilePic(result.profile_pic);
        } else {
          // Refresh profile to get updated image
          const refreshResponse = await fetch(`${API_BASE_URL}/get_consumer_profile.php?consumer_id=${consumer_id}`);
          const refreshData = await refreshResponse.json();
          if (refreshData.success && refreshData.user?.profile_pic) {
            const picUri = refreshData.user.profile_pic.startsWith('data:image/') 
              ? refreshData.user.profile_pic 
              : (refreshData.user.profile_pic_base64 ? `data:image/jpeg;base64,${refreshData.user.profile_pic_base64}` : null);
            setProfilePic(picUri);
          }
        }
        setProfilePicTimestamp(Date.now());
        Alert.alert('Success', 'Profile picture updated successfully!');
      } else {
        Alert.alert('Error', result.message || 'Failed to upload profile picture');
      }
    } catch (error) {
      console.error('Upload error:', error);
      Alert.alert('Error', 'Failed to upload profile picture. Please try again.');
    } finally {
      setUploading(false);
    }
  };

  const handleConfirmChanges = async () => {
    if (!consumer_id) return;
    if (newPassword && newPassword !== confirmPassword) {
      Alert.alert('Error', 'New password and confirm password do not match');
      return;
    }
    if (!userName.trim() || !fullName.trim()) {
      Alert.alert('Error', 'User Name and Full Name are required');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const response = await fetch(`${API_BASE_URL}/update_consumer_profile.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          consumer_id,
          full_name: fullName,
          name: fullName, // fallback
          contact_number: contactNumber,
          phone: contactNumber, // fallback
          // send password only if provided
          password: newPassword ? newPassword : undefined,
        }),
      });
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      const text = await response.text();
      
      if (!text || text.trim() === '') {
        throw new Error('Empty response from server');
      }
      
      let result;
      try {
        result = JSON.parse(text.trim());
      } catch (e) {
        console.error('ProfileScreen: Invalid JSON response:', text.substring(0, 200));
        console.error('ProfileScreen: Parse error:', e.message);
        throw new Error('Invalid response from server');
      }
      if (result.success) {
        Alert.alert('Success', 'Profile updated successfully!');
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
      } else {
        setError(result.error || result.message || 'Update failed.');
      }
    } catch (e) {
      setError('Network error.');
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}><ActivityIndicator size="large" color="#3578C9" /></View>;
  }
  if (error) {
    return <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}><Text style={{ color: 'red', fontSize: 16 }}>{error}</Text></View>;
  }

  return (
    <View style={{flex: 1, backgroundColor: '#f7fafd'}}>
      <View style={styles.navbar}>
        <TouchableOpacity style={styles.navbarMenuBtn} onPress={onOpenDrawer}>
          <Text style={styles.navbarMenuIcon}>☰</Text>
        </TouchableOpacity>
        <Text style={styles.navbarTitle}>Profile</Text>
      </View>
      <ScrollView contentContainerStyle={[styles.formContainer, isMobile && styles.formContainerMobile]}>
        {/* Profile Picture Section */}
        <View style={styles.sectionCard}>
          <Text style={styles.sectionHeader}>Profile Picture</Text>
          <View style={styles.profilePicContainer}>
            <View style={styles.profilePicWrapper}>
              {profilePic ? (
                <Image 
                  source={{ uri: profilePic.startsWith('data:') ? profilePic : `${API_BASE_URL}/${profilePic}?${profilePicTimestamp}` }} 
                  style={styles.profilePic}
                  onError={(error) => {
                    console.log('Image load error:', error);
                    setProfilePic(null);
                  }}
                  onLoad={() => console.log('Image loaded successfully')}
                />
              ) : (
                <View style={styles.defaultProfilePic}>
                  <LinearGradient
                    colors={['#E3F2FD', '#BBDEFB']}
                    style={styles.defaultProfilePicGradient}
                  >
                    <Ionicons name="person" size={60} color="#3578C9" />
                  </LinearGradient>
                </View>
              )}
              {uploading && (
                <View style={styles.uploadingOverlay}>
                  <ActivityIndicator size="small" color="#fff" />
                </View>
              )}
              {!uploading && (
                <TouchableOpacity 
                  style={styles.editPicButton}
                  onPress={handleImagePicker}
                >
                  <Ionicons name="camera" size={18} color="#fff" />
                </TouchableOpacity>
              )}
            </View>
            <TouchableOpacity 
              style={[styles.changePicButton, uploading && styles.changePicButtonDisabled]} 
              onPress={handleImagePicker}
              disabled={uploading}
            >
              <Ionicons name="camera" size={18} color="#fff" />
              <Text style={styles.changePicText}>
                {uploading ? 'Uploading...' : 'Change Picture'}
              </Text>
            </TouchableOpacity>
          </View>
        </View>
        
        <View style={styles.sectionCard}>
          <Text style={styles.sectionHeader}>Account Information</Text>
          <Text style={styles.label}>User Name</Text>
          <TextInput style={styles.input} value={userName} onChangeText={setUserName} />
          <Text style={styles.label}>Full Name</Text>
          <TextInput style={styles.input} value={fullName} onChangeText={setFullName} />
          <Text style={styles.label}>Contact Number</Text>
          <TextInput style={styles.input} value={contactNumber} onChangeText={setContactNumber} />
          <Text style={styles.label}>Default Delivery Address</Text>
          <View style={styles.addressContainer}>
            <Ionicons name="location-outline" size={18} color="#3578C9" style={styles.addressIcon} />
            <Text style={styles.addressText}>{readableAddress || 'No address on file'}</Text>
          </View>
          <TouchableOpacity 
            style={[styles.changePicButton, styles.manageAddressButton]} 
            onPress={() => navigation.navigate('AddressManagement', { user: { consumer_id } })}
          >
            <Ionicons name="location" size={18} color="#fff" />
            <Text style={styles.changePicText}>Manage Addresses</Text>
          </TouchableOpacity>
        </View>
        
        <View style={styles.sectionCard}>
          <Text style={styles.sectionHeader}>Change Password</Text>
          <Text style={styles.label}>Current Password</Text>
          <View style={styles.passwordInputContainer}>
            <TextInput 
              style={[styles.input, styles.passwordInput]} 
              value={currentPassword} 
              onChangeText={setCurrentPassword} 
              secureTextEntry={!showCurrentPassword}
              placeholder="Enter current password"
              placeholderTextColor="#999"
            />
            <TouchableOpacity 
              onPress={() => setShowCurrentPassword(!showCurrentPassword)} 
              style={styles.passwordToggle}
            >
              <Ionicons name={showCurrentPassword ? 'eye' : 'eye-off'} size={22} color="#3578C9" />
            </TouchableOpacity>
          </View>
          <Text style={styles.label}>New Password</Text>
          <View style={styles.passwordInputContainer}>
            <TextInput 
              style={[styles.input, styles.passwordInput]} 
              value={newPassword} 
              onChangeText={setNewPassword} 
              secureTextEntry={!showNewPassword}
              placeholder="Enter new password"
              placeholderTextColor="#999"
            />
            <TouchableOpacity 
              onPress={() => setShowNewPassword(!showNewPassword)} 
              style={styles.passwordToggle}
            >
              <Ionicons name={showNewPassword ? 'eye' : 'eye-off'} size={22} color="#3578C9" />
            </TouchableOpacity>
          </View>
          <Text style={styles.label}>Confirm Password</Text>
          <View style={styles.passwordInputContainer}>
            <TextInput 
              style={[styles.input, styles.passwordInput]} 
              value={confirmPassword} 
              onChangeText={setConfirmPassword} 
              secureTextEntry={!showConfirmPassword}
              placeholder="Confirm new password"
              placeholderTextColor="#999"
            />
            <TouchableOpacity 
              onPress={() => setShowConfirmPassword(!showConfirmPassword)} 
              style={styles.passwordToggle}
            >
              <Ionicons name={showConfirmPassword ? 'eye' : 'eye-off'} size={22} color="#3578C9" />
            </TouchableOpacity>
          </View>
        </View>
        <TouchableOpacity style={styles.confirmBtn} onPress={handleConfirmChanges}>
          <Text style={styles.confirmBtnText}>Confirm Changes</Text>
        </TouchableOpacity>
      </ScrollView>
      <Modal
        visible={mapPickerVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setMapPickerVisible(false)}
      >
        <View style={styles.mapModalOverlay}>
          <View style={styles.mapModalCard}>
            <View style={styles.mapHeader}>
              <Text style={styles.mapHeaderTitle}>Set Delivery Address</Text>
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
            <View style={styles.zipRow}>
              <Text style={styles.zipLabel}>Postal Code (optional)</Text>
              <TextInput
                style={styles.zipInput}
                placeholder="Enter ZIP if not detected"
                keyboardType="number-pad"
                value={zipOverride}
                onChangeText={setZipOverride}
              />
            </View>
            <View style={styles.mapButtonsRow}>
              <TouchableOpacity style={[styles.mapButton, styles.mapButtonCancel]} onPress={() => setMapPickerVisible(false)}>
                <Text style={styles.mapButtonCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.mapButton, styles.mapButtonConfirm]} onPress={confirmMapPick}>
                <Text style={styles.mapButtonConfirmText}>Use This Location</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

    </View>
  );
}

function CustomDrawerContent({ consumer_id, onClose, navigation }) {
  const [userName, setUserName] = useState('');
  const [profilePic, setProfilePic] = useState(null);
  const [profilePicTimestamp, setProfilePicTimestamp] = useState(Date.now());
  const [uploading, setUploading] = useState(false);

  const fetchProfile = () => {
    if (!consumer_id) return;
    fetch(`${API_BASE_URL}/get_consumer_profile.php?consumer_id=${consumer_id}`)
      .then(res => {
        if (!res.ok) {
          throw new Error(`HTTP error! status: ${res.status}`);
        }
        return res.text();
      })
      .then(text => {
        if (!text || text.trim() === '') {
          console.error('ProfileScreen drawer: Empty response from server');
          return;
        }
        try {
          const data = JSON.parse(text.trim());
        if (data.success && data.user) {
            setUserName(data.user.name || data.user.full_name || '');
          // Handle profile_pic - it can be a data URI (base64) or null
          if (data.user.profile_pic && (data.user.profile_pic.startsWith('data:image/') || data.user.profile_pic_base64)) {
            const picUri = data.user.profile_pic.startsWith('data:image/') 
              ? data.user.profile_pic 
              : (data.user.profile_pic_base64 ? `data:image/jpeg;base64,${data.user.profile_pic_base64}` : null);
            setProfilePic(picUri);
          } else {
            setProfilePic(null);
          }
          setProfilePicTimestamp(Date.now());
          }
        } catch (e) {
          console.error('ProfileScreen drawer: Invalid JSON response:', text.substring(0, 200));
          console.error('ProfileScreen drawer: Parse error:', e.message);
        }
      })
      .catch(error => {
        console.error('ProfileScreen drawer: Fetch error:', error.message);
      });
  };

  useEffect(() => {
    fetchProfile();
  }, [consumer_id]);

  const [isLoggingOut, setIsLoggingOut] = useState(false);

  const handleLogout = () => {
    // Prevent duplicate logout attempts
    if (isLoggingOut) {
      return;
    }

    Alert.alert(
      'Logout',
      'Are you sure you want to logout? You will need to login again to access your account.',
      [
        {
          text: 'Cancel',
          style: 'cancel',
        },
        {
          text: 'Logout',
          style: 'destructive',
          onPress: async () => {
            try {
              setIsLoggingOut(true);
              
              // Close drawer first
              onClose();
              
              // Small delay to ensure drawer closes smoothly
              await new Promise(resolve => setTimeout(resolve, 300));
              
              // Clear any user session data (if stored locally)
              // In a real app, you might want to clear AsyncStorage or other storage
              // For now, we'll just reset navigation
              
              // Navigate to login screen
              navigation.reset({ 
                index: 0, 
                routes: [{ name: 'ConsumerLogin' }] 
              });
              
              // Reset state after navigation
              setTimeout(() => {
                setIsLoggingOut(false);
              }, 500);
              
            } catch (error) {
              console.error('Logout error:', error);
              Alert.alert('Error', 'An error occurred during logout. Please try again.');
              setIsLoggingOut(false);
            }
          },
        },
      ]
    );
  };

  const imageUri = profilePic ? (profilePic.startsWith('data:') ? profilePic : `${API_BASE_URL}/${profilePic}?${profilePicTimestamp}`) : null;

  return (
    <View style={styles.container}>
      <LinearGradient colors={["#3FE0E8", "#3578C9"]} style={styles.header}>
        <Image source={require('../assets/Icon1.png')} style={styles.logo} resizeMode="contain" />
        <Text style={styles.welcomeText}>Welcome Back!</Text>
        <Text style={styles.userText}>{userName || 'User'}</Text>
      </LinearGradient>
      
      <ScrollView style={styles.drawerContent}>
        <View style={styles.drawerItems}>
          <TouchableOpacity style={styles.drawerItem} onPress={() => {
            onClose();
            navigation.navigate('Profile', { user: { consumer_id } });
          }}>
            <Text style={styles.drawerIcon}>👤</Text>
            <Text style={styles.drawerText}>My Account</Text>
          </TouchableOpacity>
          
          <TouchableOpacity style={styles.drawerItem} onPress={() => {
            onClose();
            navigation.navigate('MyPurchases', { user: { consumer_id } });
          }}>
            <Text style={styles.drawerIcon}>🛒</Text>
            <Text style={styles.drawerText}>My Purchase</Text>
          </TouchableOpacity>
          
          <TouchableOpacity style={styles.drawerItem} onPress={() => {
            onClose();
            navigation.navigate('TrackOrder', { user: { consumer_id } });
          }}>
            <Text style={styles.drawerIcon}>📍</Text>
            <Text style={styles.drawerText}>Track Order</Text>
          </TouchableOpacity>
          
          <TouchableOpacity style={styles.drawerItem} onPress={() => {
            onClose();
            navigation.navigate('ScheduledOrders', { user: { consumer_id } });
          }}>
            <Text style={styles.drawerIcon}>📅</Text>
            <Text style={styles.drawerText}>Scheduled Orders</Text>
          </TouchableOpacity>
          
          <TouchableOpacity style={styles.drawerItem} onPress={() => {
            onClose();
            navigation.navigate('Notification', { user: { consumer_id } });
          }}>
            <Text style={styles.drawerIcon}>🔔</Text>
            <Text style={styles.drawerText}>Notification</Text>
          </TouchableOpacity>
          
          <TouchableOpacity style={styles.drawerItem} onPress={() => {
            onClose();
            navigation.navigate('AddressManagement', { user: { consumer_id } });
          }}>
            <Text style={styles.drawerIcon}>📍</Text>
            <Text style={styles.drawerText}>My Addresses</Text>
          </TouchableOpacity>
          
          <TouchableOpacity style={styles.drawerItem} onPress={() => {
            onClose();
            navigation.navigate('Profile', { user: { consumer_id }, scrollTo: 'password' });
          }}>
            <Text style={styles.drawerIcon}>🔒</Text>
            <Text style={styles.drawerText}>Change Password</Text>
          </TouchableOpacity>
          
          <TouchableOpacity style={styles.drawerItem} onPress={() => {
            onClose();
            navigation.navigate('HelpSupport');
          }}>
            <Text style={styles.drawerIcon}>❓</Text>
            <Text style={styles.drawerText}>Help & Support</Text>
          </TouchableOpacity>
          
          
          <TouchableOpacity style={styles.drawerItem} onPress={() => {
            onClose();
            navigation.navigate('Feedback');
          }}>
            <Text style={styles.drawerIcon}>💬</Text>
            <Text style={styles.drawerText}>Feedback</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
      
      <View style={styles.bottomSection}>
        <TouchableOpacity 
          style={[styles.logoutButton, isLoggingOut && styles.logoutButtonDisabled]} 
          onPress={handleLogout}
          disabled={isLoggingOut}
        >
          {isLoggingOut ? (
            <Text style={styles.logoutIcon}>⏳</Text>
          ) : (
            <Text style={styles.logoutIcon}>🚪</Text>
          )}
          <Text style={styles.logoutText}>{isLoggingOut ? 'Logging out...' : 'Logout'}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

export default function ProfileScreen({ route, navigation }) {
  const consumer_id = route?.params?.user?.consumer_id || route?.params?.consumer_id;
  const [drawerVisible, setDrawerVisible] = useState(false);
  const [drawerAnim] = useState(new Animated.Value(0));
  const screenWidth = Dimensions.get('window').width;
  
  console.log('ProfileScreen route params:', route?.params);
  console.log('ProfileScreen user:', route?.params?.user);
  console.log('ProfileScreen consumer_id:', consumer_id);
  
  if (!consumer_id) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f4f7fb' }}>
        <Text style={{ fontSize: 18, color: '#666', textAlign: 'center', marginBottom: 16 }}>
          User session not found
        </Text>
        <Text style={{ fontSize: 14, color: '#999', textAlign: 'center', paddingHorizontal: 32 }}>
          Please go back to the main screen and try accessing your profile again.
        </Text>
      </View>
    );
  }

  const openDrawer = () => {
    setDrawerVisible(true);
    Animated.timing(drawerAnim, { 
      toValue: 1, 
      duration: 300, 
      useNativeDriver: true 
    }).start();
  };

  const closeDrawer = () => {
    Animated.timing(drawerAnim, { 
      toValue: 0, 
      duration: 300, 
      useNativeDriver: true 
    }).start(() => {
      setDrawerVisible(false);
    });
  };

  return (
    <View style={{ flex: 1 }}>
      <ProfileForm 
        navigation={navigation} 
        route={{ params: { consumer_id } }} 
        onOpenDrawer={openDrawer}
      />
      
      {drawerVisible && (
        <View style={styles.drawerOverlay}>
          <TouchableOpacity 
            style={styles.drawerBackdrop} 
            onPress={closeDrawer}
            activeOpacity={1}
          />
          <Animated.View 
            style={[
              styles.drawerContainer,
              {
                transform: [{
                  translateX: drawerAnim.interpolate({
                    inputRange: [0, 1],
                    outputRange: [-screenWidth * 0.8, 0]
                  })
                }]
              }
            ]}
          >
            <CustomDrawerContent 
              consumer_id={consumer_id}
              onClose={closeDrawer}
              navigation={navigation}
            />
          </Animated.View>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f4f7fb',
  },
  header: {
    padding: 20,
    paddingTop: 40,
    paddingBottom: 30,
    alignItems: 'center',
  },
  logo: {
    width: 80,
    height: 45,
    marginBottom: 15,
  },
  welcomeText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 5,
  },
  userText: {
    color: '#fff',
    fontSize: 16,
    opacity: 0.9,
  },
  drawerContent: {
    flex: 1,
  },
  drawerItems: {
    paddingTop: 10,
  },
  bottomSection: {
    padding: 20,
    borderTopWidth: 1,
    borderTopColor: '#e0eaf0',
  },
  logoutButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 15,
    paddingHorizontal: 20,
    backgroundColor: '#fff',
    borderRadius: 12,
    elevation: 2,
    shadowColor: '#3578C9',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  logoutIcon: {
    fontSize: 24,
    marginRight: 15,
  },
  logoutText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#ff3b30',
  },
  logoutButtonDisabled: {
    opacity: 0.5,
  },
  drawerIcon: {
    fontSize: 22,
    marginRight: 10,
  },
  drawerOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 1000,
  },
  drawerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  drawerContainer: {
    position: 'absolute',
    top: 0,
    left: 0,
    bottom: 0,
    width: '80%',
    backgroundColor: '#fff',
    borderTopRightRadius: 20,
    borderBottomRightRadius: 20,
  },
  drawerItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 15,
    paddingHorizontal: 20,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  drawerText: {
    fontSize: 16,
    color: '#3578C9',
    fontWeight: '500',
    marginLeft: 15,
  },
  formContainer: {
    flexGrow: 1,
    backgroundColor: '#f7fafd',
    borderRadius: 12,
    padding: 20,
    minWidth: 260,
    maxWidth: 500,
    alignSelf: 'center',
    paddingTop: 48,
  },
  formContainerMobile: {
    minWidth: undefined,
    maxWidth: '100%',
    alignSelf: 'stretch',
    padding: 10,
    borderRadius: 10,
    paddingTop: 48,
  },
  sectionCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    marginBottom: 20,
    elevation: 3,
    shadowColor: '#3578C9',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8,
    borderWidth: 1,
    borderColor: '#F0F4F8',
  },
  sectionHeader: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#3578C9',
    marginBottom: 16,
    letterSpacing: 0.3,
  },
  label: {
    fontSize: 14,
    color: '#666',
    marginTop: 12,
    marginBottom: 6,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  input: {
    backgroundColor: '#F8F9FA',
    borderRadius: 12,
    paddingVertical: 14,
    paddingHorizontal: 16,
    fontSize: 16,
    marginBottom: 12,
    color: '#222',
    borderWidth: 1.5,
    borderColor: '#E1E8ED',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 1,
  },
  photoSection: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 10,
    paddingBottom: 10,
  },
  photoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
    marginBottom: 8,
  },
  avatarCircleLarge: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#ccc',
    marginRight: 18,
  },
  changePhotoText: {
    color: '#3FE0E8',
    fontSize: 18,
    textDecorationLine: 'underline',
  },
  confirmBtn: {
    backgroundColor: '#3578C9',
    borderRadius: 30,
    paddingVertical: 16,
    paddingHorizontal: 40,
    alignSelf: 'center',
    elevation: 4,
    shadowColor: '#3578C9',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    marginTop: 20,
    marginBottom: 30,
    minWidth: 200,
  },
  confirmBtnText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
    letterSpacing: 0.5,
    textAlign: 'center',
  },
  navbar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#3578C9',
    height: 54,
    paddingHorizontal: 10,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
  },
  navbarMenuBtn: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 8,
  },
  navbarMenuIcon: {
    fontSize: 28,
    color: '#fff',
    fontWeight: 'bold',
    textAlign: 'center',
    letterSpacing: 2,
  },
  navbarTitle: {
    color: '#fff',
    fontSize: 20,
    fontWeight: 'bold',
    textAlign: 'center',
    flex: 1,
    marginRight: 44, // to balance the menu button
  },
  changePhotoDrawerText: {
    color: '#3FE0E8',
    fontSize: 16,
    textDecorationLine: 'underline',
    marginBottom: 8,
    alignSelf: 'center',
  },
  loadingOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(255,255,255,0.7)',
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 30,
  },
  profilePicContainer: {
    alignItems: 'center',
    paddingVertical: 24,
  },
  profilePicWrapper: {
    position: 'relative',
    marginBottom: 20,
  },
  profilePic: {
    width: 140,
    height: 140,
    borderRadius: 70,
    backgroundColor: '#f0f0f0',
    borderWidth: 4,
    borderColor: '#fff',
    shadowColor: '#3578C9',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 6,
  },
  defaultProfilePic: {
    width: 140,
    height: 140,
    borderRadius: 70,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#3578C9',
    borderStyle: 'dashed',
    shadowColor: '#3578C9',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 4,
  },
  defaultProfilePicGradient: {
    width: '100%',
    height: '100%',
    borderRadius: 70,
    justifyContent: 'center',
    alignItems: 'center',
  },
  editPicButton: {
    position: 'absolute',
    bottom: 0,
    right: 0,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#3578C9',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 3,
    borderColor: '#fff',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 5,
  },
  uploadingOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 60,
    justifyContent: 'center',
    alignItems: 'center',
  },
  // Map modal styles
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
  zipRow: {
    paddingHorizontal: 14,
    paddingTop: 10,
  },
  zipLabel: {
    color: '#666',
    marginBottom: 6,
  },
  zipInput: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    padding: 10,
    marginBottom: 10,
  },
  mapButtonsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    padding: 12,
  },
  mapButton: {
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
  changePicButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#3578C9',
    paddingVertical: 14,
    paddingHorizontal: 24,
    borderRadius: 30,
    shadowColor: '#3578C9',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    elevation: 4,
  },
  changePicButtonDisabled: {
    opacity: 0.6,
  },
  changePicText: {
    marginLeft: 8,
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: 0.3,
  },
  manageAddressButton: {
    marginTop: 8,
  },
  addressContainer: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#F8F9FA',
    borderRadius: 12,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E1E8ED',
  },
  addressIcon: {
    marginRight: 10,
    marginTop: 2,
  },
  addressText: {
    flex: 1,
    color: '#333',
    fontSize: 15,
    lineHeight: 22,
  },
  passwordInputContainer: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
    position: 'relative',
  },
  passwordInput: {
    flex: 1,
    paddingRight: 50,
  },
  passwordToggle: {
    position: 'absolute',
    right: 16,
    height: '100%',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
}); 