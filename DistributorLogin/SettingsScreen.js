import React, { useState, useEffect, useRef } from 'react';
import { 
  View, 
  Text, 
  StyleSheet, 
  ScrollView, 
  TouchableOpacity, 
  Switch, 
  Alert, 
  TextInput,
  Modal,
  ActivityIndicator
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import { API_BASE_URL } from '../config/api';
import { Ionicons } from '@expo/vector-icons';
import MapView, { Marker } from 'react-native-maps';
import * as Location from 'expo-location';

export default function SettingsScreen({ navigation, route }) {
  const backPressingRef = useRef(false);
  const handleBackPress = () => {
    if (backPressingRef.current) return;
    backPressingRef.current = true;
    navigation.goBack();
    setTimeout(() => { backPressingRef.current = false; }, 600);
  };
  const distributor = route?.params?.distributor;
  const hasDistributor = !!distributor?.distributor_id;
  const [loading, setLoading] = useState(false);
  const [settings, setSettings] = useState({
    notifications: true,
    orderAlerts: true,
    customerMessages: true,
    salesReports: false,
    darkMode: false,
    autoLogout: true,
    dataSync: true
  });
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [showPasswordModal, setShowPasswordModal] = useState(false);
  const [showShopModal, setShowShopModal] = useState(false);
  const [shopImage, setShopImage] = useState(null); // { uri, base64 }
  const [profileData, setProfileData] = useState({
    name: distributor?.name || '',
    email: distributor?.email || '',
    phone: distributor?.phone || '',
    shopName: ''
  });
  const [passwordData, setPasswordData] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  });
  const [shopData, setShopData] = useState({
    businessName: '',
    address: '',
    phone: '',
    email: '',
    businessHours: '',
    description: ''
  });
  const [addressParts, setAddressParts] = useState({
    street: '',
    city: '',
    province: '',
    zip_code: '',
    latitude: null,
    longitude: null,
  });
  const [mapPickerVisible, setMapPickerVisible] = useState(false);
  const [mapRegion, setMapRegion] = useState(null);
  const [pickedCoords, setPickedCoords] = useState(null);
  const [isMapInitializing, setIsMapInitializing] = useState(false);
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  useEffect(() => {
    if (distributor?.distributor_id) {
      fetchShopName();
      fetchShopDetails();
    }
  }, [distributor]);

  const fetchShopName = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/get_shop_name.php?distributor_id=${distributor.distributor_id}`);
      const data = await response.json();
      if (data.success && data.shop_name) {
        setProfileData(prev => ({ ...prev, shopName: data.shop_name }));
        setShopData(prev => ({ ...prev, businessName: data.shop_name }));
      }
    } catch (error) {
      console.log('Error fetching shop name:', error);
    }
  };

  const fetchShopDetails = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/get_shop_details.php?distributor_id=${distributor.distributor_id}`);
      const data = await response.json();
      if (data.success) {
        setShopData(prev => ({
          ...prev,
          businessName: data.shop.name || data.shop.business_name || '',
          address: data.shop.address || '',
          phone: data.shop.phone || '',
          email: data.shop.email || '',
          businessHours: data.shop.business_hours || '',
          description: data.shop.description || ''
        }));
        // Try prefill lat/lon if available from shop
        if (data.shop.latitude && data.shop.longitude) {
          setAddressParts(prev => ({ ...prev, latitude: parseFloat(data.shop.latitude), longitude: parseFloat(data.shop.longitude) }));
        }
      }
    } catch (error) {
      console.log('Error fetching shop details:', error);
    }
  };

  const toggleSetting = (key) => {
    setSettings(prev => ({
      ...prev,
      [key]: !prev[key]
    }));
  };

  const handleProfileUpdate = async () => {
    if (!profileData.name.trim() || !profileData.email.trim()) {
      Alert.alert('Error', 'Name and email are required fields');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/update_distributor_profile.php`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          distributor_id: distributor.distributor_id,
          name: profileData.name.trim(),
          email: profileData.email.trim(),
          phone: profileData.phone.trim()
        }),
      });
      
      const data = await response.json();
      if (data.success) {
        Alert.alert('Success', 'Profile updated successfully!');
        setShowProfileModal(false);
      } else {
        Alert.alert('Error', data.error || 'Failed to update profile');
      }
    } catch (error) {
      Alert.alert('Error', 'Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordChange = async () => {
    if (!passwordData.currentPassword || !passwordData.newPassword || !passwordData.confirmPassword) {
      Alert.alert('Error', 'All password fields are required');
      return;
    }

    if (passwordData.newPassword !== passwordData.confirmPassword) {
      Alert.alert('Error', 'New password and confirm password do not match');
      return;
    }

    if (passwordData.newPassword.length < 6) {
      Alert.alert('Error', 'New password must be at least 6 characters long');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/update_distributor_password.php`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          distributor_id: distributor.distributor_id,
          current_password: passwordData.currentPassword,
          new_password: passwordData.newPassword
        }),
      });
      
      const data = await response.json();
      if (data.success) {
        Alert.alert('Success', 'Password updated successfully!');
        setShowPasswordModal(false);
        setPasswordData({ currentPassword: '', newPassword: '', confirmPassword: '' });
      } else {
        Alert.alert('Error', data.error || 'Failed to update password');
      }
    } catch (error) {
      Alert.alert('Error', 'Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleShopUpdate = async () => {
    if (!shopData.businessName.trim()) {
      Alert.alert('Error', 'Business name is required');
      return;
    }

    setLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/update_shop_info.php`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          distributor_id: distributor.distributor_id,
          shop_name: shopData.businessName.trim(),
          business_name: shopData.businessName.trim(), // fallback for backward compatibility
          address: shopData.address.trim(),
          phone: shopData.phone.trim(),
          email: shopData.email.trim(),
          business_hours: shopData.businessHours.trim(),
          description: shopData.description.trim()
        }),
      });
      
      const data = await response.json();
      if (data.success) {
        // Update distributor_address with precise parts if available
        try {
          const addrRes = await fetch(`${API_BASE_URL}/update_distributor_address.php`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              distributor_id: distributor.distributor_id,
              street: addressParts.street || '',
              city: addressParts.city || '',
              province: addressParts.province || '',
              zip_code: addressParts.zip_code || '',
              latitude: addressParts.latitude,
              longitude: addressParts.longitude,
            })
          });
          const addrData = await addrRes.json();
          if (!addrData.success) {
            console.log('Distributor address update failed:', addrData.error || addrData.message);
          }
        } catch (e) {
          console.log('Distributor address update error:', e?.message);
        }
        Alert.alert('Success', 'Shop information updated successfully!');
        setShowShopModal(false);
        fetchShopName(); // Refresh shop name in profile
      } else {
        Alert.alert('Error', data.error || 'Failed to update shop information');
      }
    } catch (error) {
      Alert.alert('Error', 'Network error. Please try again.');
    } finally {
      setLoading(false);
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

  const extractFromRN = (r) => {
    return {
      street: r.street || '',
      city: r.city || r.subregion || r.district || '',
      province: r.region || '',
      zip_code: r.postalCode || '',
    };
  };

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
        // If zip_code missing, try OSM fallback to enrich
        if (!parts.zip_code) {
          try {
            const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1&accept-language=en`);
            const data = await res.json();
            const osmParts = extractFromOSM(data);
            parts.zip_code = osmParts.zip_code || parts.zip_code;
            // Also backfill street/city/province if empty
            parts.street = parts.street || osmParts.street;
            parts.city = parts.city || osmParts.city;
            parts.province = parts.province || osmParts.province;
            if (!parts.zip_code) {
              // broader zoom fallback
              try {
                const res2 = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=10&addressdetails=1&accept-language=en`);
                const data2 = await res2.json();
                const osmParts2 = extractFromOSM(data2);
                parts.zip_code = osmParts2.zip_code || parts.zip_code;
              } catch {}
              // final fallback: BigDataCloud
              if (!parts.zip_code) {
                try {
                  const bdc = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=en`);
                  const bdcData = await bdc.json();
                  parts.zip_code = bdcData.postcode || bdcData.postcodeLocality || parts.zip_code;
                } catch {}
              }
            }
          } catch {}
        }
      } else {
        try {
          const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=18&addressdetails=1&accept-language=en`);
          const data = await res.json();
          parts = extractFromOSM(data);
          if (!parts.zip_code) {
            // broader zoom fallback
            try {
              const res2 = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}&zoom=10&addressdetails=1&accept-language=en`);
              const data2 = await res2.json();
              const osmParts2 = extractFromOSM(data2);
              parts.zip_code = osmParts2.zip_code || parts.zip_code;
            } catch {}
            // final fallback: BigDataCloud
            if (!parts.zip_code) {
              try {
                const bdc = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=en`);
                const bdcData = await bdc.json();
                parts.zip_code = bdcData.postcode || bdcData.postcodeLocality || parts.zip_code;
              } catch {}
            }
          }
        } catch {}
      }
    } catch (e) {}

    const newParts = { ...parts, latitude, longitude };
    setAddressParts(newParts);
    // Update human-readable address field too
    const readable = [parts.street, parts.city, parts.province, parts.zip_code].filter(Boolean).join(', ');
    setShopData(prev => ({ ...prev, address: readable }));
    
    // Immediately upsert distributor_address
    try {
      const addrRes = await fetch(`${API_BASE_URL}/update_distributor_address.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          distributor_id: distributor.distributor_id,
          street: newParts.street || '',
          city: newParts.city || '',
          province: newParts.province || '',
          zip_code: newParts.zip_code || '',
          latitude: newParts.latitude,
          longitude: newParts.longitude,
        })
      });
      const addrData = await addrRes.json();
      if (addrData.success) {
        Alert.alert('Location Updated', 'Your shop location was updated successfully.');
      } else {
        Alert.alert('Update Failed', addrData.error || 'Could not update distributor address.');
      }
    } catch (e) {
      Alert.alert('Network Error', 'Could not reach the server to update address.');
    }
    
    setMapPickerVisible(false);
  };

  const handleUploadShopPhoto = async () => {
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (perm.status !== 'granted') {
        Alert.alert('Permission required', 'Media Library permission not granted');
        return;
      }
      const result = await ImagePicker.launchImageLibraryAsync({ base64: true, quality: 0.7 });
      if (result.canceled) return;
      const asset = result.assets[0];
      setShopImage({ uri: asset.uri, base64: asset.base64 });

      const res = await fetch(`${API_BASE_URL}/upload_shop_photo.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ distributor_id: distributor.distributor_id, image_base64: asset.base64 })
      });
      const data = await res.json();
      if (data.success) {
        Alert.alert('Success', 'Shop photo updated');
      } else {
        Alert.alert('Error', data.message || 'Failed to upload shop photo');
      }
    } catch (e) {
      Alert.alert('Error', e?.message || 'Unexpected error');
    }
  };

  const handleDataExport = () => {
    Alert.alert(
      'Export Data',
      'This will export your sales data, orders, and customer information. Continue?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Export', onPress: () => {
          Alert.alert('Export Started', 'Your data export has been initiated. You will receive a notification when it\'s ready.');
        }}
      ]
    );
  };

  const handleClearCache = () => {
    Alert.alert(
      'Clear Cache',
      'This will clear all cached data. The app may take longer to load next time. Continue?',
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Clear', style: 'destructive', onPress: () => {
          Alert.alert('Cache Cleared', 'All cached data has been cleared successfully.');
        }}
      ]
    );
  };

  const SettingItem = ({ icon, title, subtitle, onPress, showSwitch = false, switchValue = false, onSwitchChange }) => (
    <TouchableOpacity style={styles.settingItem} onPress={onPress} disabled={showSwitch || !hasDistributor}>
      <View style={styles.settingLeft}>
        <Text style={styles.settingIcon}>{icon}</Text>
        <View style={styles.settingText}>
          <Text style={styles.settingTitle}>{title}</Text>
          {subtitle && <Text style={styles.settingSubtitle}>{subtitle}</Text>}
        </View>
      </View>
      {showSwitch ? (
        <Switch
          value={switchValue}
          onValueChange={() => hasDistributor && onSwitchChange && onSwitchChange()}
          trackColor={{ false: '#e0e0e0', true: '#3FE0E8' }}
          thumbColor={switchValue ? '#3578C9' : '#f4f3f4'}
        />
      ) : (
        <Ionicons name="chevron-forward" size={20} color="#ccc" />
      )}
    </TouchableOpacity>
  );

  return (
    <View style={styles.container}>
      <LinearGradient colors={["#3FE0E8", "#3578C9"]} style={styles.header}>
        <TouchableOpacity onPress={handleBackPress} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Settings</Text>
      </LinearGradient>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        {!hasDistributor && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>Distributor context missing. Settings are limited.</Text>
          </View>
        )}
        {/* Account Settings */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Account Settings</Text>
          <View style={styles.card}>
            <SettingItem
              icon="👤"
              title="Edit Profile"
              subtitle="Update your personal information"
              onPress={() => hasDistributor && setShowProfileModal(true)}
            />
            <View style={styles.divider} />
            <SettingItem
              icon="🔒"
              title="Change Password"
              subtitle="Update your account password"
              onPress={() => hasDistributor && setShowPasswordModal(true)}
            />
            <View style={styles.divider} />
            <SettingItem
              icon="🏪"
              title="Shop Information"
              subtitle={profileData.shopName || 'Manage your shop details'}
              onPress={() => hasDistributor && setShowShopModal(true)}
            />
          </View>
        </View>

        {/* Notification Settings */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Notifications</Text>
          <View style={styles.card}>
            <SettingItem
              icon="🔔"
              title="Push Notifications"
              subtitle="Receive notifications on your device"
              showSwitch={true}
              switchValue={settings.notifications}
              onSwitchChange={() => toggleSetting('notifications')}
            />
            <View style={styles.divider} />
            <SettingItem
              icon="🛒"
              title="Order Alerts"
              subtitle="Get notified for new orders"
              showSwitch={true}
              switchValue={settings.orderAlerts}
              onSwitchChange={() => toggleSetting('orderAlerts')}
            />
            <View style={styles.divider} />
            <SettingItem
              icon="✉️"
              title="Customer Messages"
              subtitle="Notifications for customer inquiries"
              showSwitch={true}
              switchValue={settings.customerMessages}
              onSwitchChange={() => toggleSetting('customerMessages')}
            />
            <View style={styles.divider} />
            <SettingItem
              icon="📊"
              title="Sales Reports"
              subtitle="Weekly and monthly sales summaries"
              showSwitch={true}
              switchValue={settings.salesReports}
              onSwitchChange={() => toggleSetting('salesReports')}
            />
          </View>
        </View>

        {/* App Settings */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>App Settings</Text>
          <View style={styles.card}>
            <SettingItem
              icon="🌙"
              title="Dark Mode"
              subtitle="Switch to dark theme"
              showSwitch={true}
              switchValue={settings.darkMode}
              onSwitchChange={() => toggleSetting('darkMode')}
            />
            <View style={styles.divider} />
            <SettingItem
              icon="🔄"
              title="Auto Logout"
              subtitle="Automatically logout after inactivity"
              showSwitch={true}
              switchValue={settings.autoLogout}
              onSwitchChange={() => toggleSetting('autoLogout')}
            />
            <View style={styles.divider} />
            <SettingItem
              icon="☁️"
              title="Data Sync"
              subtitle="Sync data automatically"
              showSwitch={true}
              switchValue={settings.dataSync}
              onSwitchChange={() => toggleSetting('dataSync')}
            />
          </View>
        </View>

        {/* Data Management */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Data Management</Text>
          <View style={styles.card}>
            <SettingItem
              icon="📤"
              title="Export Data"
              subtitle="Download your business data"
              onPress={() => hasDistributor && handleDataExport()}
            />
            <View style={styles.divider} />
            <SettingItem
              icon="🗑️"
              title="Clear Cache"
              subtitle="Free up storage space"
              onPress={() => hasDistributor && handleClearCache()}
            />
          </View>
        </View>

        {/* Support */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Support</Text>
          <View style={styles.card}>
            <SettingItem
              icon="❓"
              title="Help & FAQ"
              subtitle="Get help and find answers"
              onPress={() => Alert.alert('Help', 'Help and FAQ section coming soon!')}
            />
            <View style={styles.divider} />
            <SettingItem
              icon="📞"
              title="Contact Support"
              subtitle="Get in touch with our team"
              onPress={() => Alert.alert('Contact', 'Contact support at support@pureflow.com')}
            />
            <View style={styles.divider} />
            <SettingItem
              icon="⭐"
              title="Rate App"
              subtitle="Rate us on the app store"
              onPress={() => Alert.alert('Rate App', 'Thank you for your feedback!')}
            />
          </View>
        </View>

        {/* App Info */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>App Information</Text>
          <View style={styles.card}>
            <SettingItem
              icon="ℹ️"
              title="Version"
              subtitle="1.0.0"
              onPress={() => {}}
            />
            <View style={styles.divider} />
            <SettingItem
              icon="📋"
              title="Terms of Service"
              subtitle="Read our terms and conditions"
              onPress={() => Alert.alert('Terms', 'Terms of Service coming soon!')}
            />
            <View style={styles.divider} />
            <SettingItem
              icon="🔒"
              title="Privacy Policy"
              subtitle="How we protect your data"
              onPress={() => Alert.alert('Privacy', 'Privacy Policy coming soon!')}
            />
          </View>
        </View>
      </ScrollView>

      {/* Profile Update Modal */}
      <Modal
        visible={showProfileModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowProfileModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Edit Profile</Text>
              <TouchableOpacity onPress={() => setShowProfileModal(false)}>
                <Ionicons name="close" size={24} color="#666" />
              </TouchableOpacity>
            </View>
            
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Full Name *</Text>
              <TextInput
                style={styles.input}
                value={profileData.name}
                onChangeText={(text) => setProfileData(prev => ({ ...prev, name: text }))}
                placeholder="Enter your full name"
              />
            </View>
            
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Email *</Text>
              <TextInput
                style={styles.input}
                value={profileData.email}
                onChangeText={(text) => setProfileData(prev => ({ ...prev, email: text }))}
                placeholder="Enter your email"
                keyboardType="email-address"
              />
            </View>
            
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Phone Number</Text>
              <TextInput
                style={styles.input}
                value={profileData.phone}
                onChangeText={(text) => setProfileData(prev => ({ ...prev, phone: text }))}
                placeholder="Enter your phone number"
                keyboardType="phone-pad"
              />
            </View>

            <TouchableOpacity 
              style={[styles.updateButton, loading && styles.updateButtonDisabled]} 
              onPress={handleProfileUpdate}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.updateButtonText}>Update Profile</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Password Change Modal */}
      <Modal
        visible={showPasswordModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowPasswordModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Change Password</Text>
              <TouchableOpacity onPress={() => setShowPasswordModal(false)}>
                <Ionicons name="close" size={24} color="#666" />
              </TouchableOpacity>
            </View>
            
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Current Password *</Text>
              <View style={styles.passwordInputContainer}>
                <TextInput
                  style={[styles.input, { flex: 1, paddingRight: 40 }]}
                  value={passwordData.currentPassword}
                  onChangeText={(text) => setPasswordData(prev => ({ ...prev, currentPassword: text }))}
                  placeholder="Enter current password"
                  secureTextEntry={!showCurrentPassword}
                />
                <TouchableOpacity 
                  onPress={() => setShowCurrentPassword(!showCurrentPassword)} 
                  style={styles.eyeIcon}
                >
                  <Ionicons name={showCurrentPassword ? 'eye' : 'eye-off'} size={22} color="#3578C9" />
                </TouchableOpacity>
              </View>
            </View>
            
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>New Password *</Text>
              <View style={styles.passwordInputContainer}>
                <TextInput
                  style={[styles.input, { flex: 1, paddingRight: 40 }]}
                  value={passwordData.newPassword}
                  onChangeText={(text) => setPasswordData(prev => ({ ...prev, newPassword: text }))}
                  placeholder="Enter new password"
                  secureTextEntry={!showNewPassword}
                />
                <TouchableOpacity 
                  onPress={() => setShowNewPassword(!showNewPassword)} 
                  style={styles.eyeIcon}
                >
                  <Ionicons name={showNewPassword ? 'eye' : 'eye-off'} size={22} color="#3578C9" />
                </TouchableOpacity>
              </View>
            </View>
            
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Confirm New Password *</Text>
              <View style={styles.passwordInputContainer}>
                <TextInput
                  style={[styles.input, { flex: 1, paddingRight: 40 }]}
                  value={passwordData.confirmPassword}
                  onChangeText={(text) => setPasswordData(prev => ({ ...prev, confirmPassword: text }))}
                  placeholder="Confirm new password"
                  secureTextEntry={!showConfirmPassword}
                />
                <TouchableOpacity 
                  onPress={() => setShowConfirmPassword(!showConfirmPassword)} 
                  style={styles.eyeIcon}
                >
                  <Ionicons name={showConfirmPassword ? 'eye' : 'eye-off'} size={22} color="#3578C9" />
                </TouchableOpacity>
              </View>
            </View>

            <TouchableOpacity 
              style={[styles.updateButton, loading && styles.updateButtonDisabled]} 
              onPress={handlePasswordChange}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.updateButtonText}>Update Password</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Shop Information Modal */}
      <Modal
        visible={showShopModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowShopModal(false)}
      >
        <View style={styles.modalOverlay}>
          <ScrollView style={styles.modalContent} showsVerticalScrollIndicator={false}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Shop Information</Text>
              <TouchableOpacity onPress={() => setShowShopModal(false)}>
                <Ionicons name="close" size={24} color="#666" />
              </TouchableOpacity>
            </View>
            
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Business Name *</Text>
              <TextInput
                style={styles.input}
                value={shopData.businessName}
                onChangeText={(text) => setShopData(prev => ({ ...prev, businessName: text }))}
                placeholder="Enter business name"
              />
            </View>
            
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Address</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={shopData.address}
                onChangeText={(text) => setShopData(prev => ({ ...prev, address: text }))}
                placeholder="Enter shop address"
                multiline={true}
                numberOfLines={3}
              />
              <TouchableOpacity style={[styles.updateButton, { marginTop: 10 }]} onPress={openMapPicker}>
                <Text style={styles.updateButtonText}>🗺️ Pin on Map</Text>
              </TouchableOpacity>
            </View>
            
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Phone Number</Text>
              <TextInput
                style={styles.input}
                value={shopData.phone}
                onChangeText={(text) => setShopData(prev => ({ ...prev, phone: text }))}
                placeholder="Enter shop phone number"
                keyboardType="phone-pad"
              />
            </View>
            
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Email</Text>
              <TextInput
                style={styles.input}
                value={shopData.email}
                onChangeText={(text) => setShopData(prev => ({ ...prev, email: text }))}
                placeholder="Enter shop email"
                keyboardType="email-address"
              />
            </View>
            
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Business Hours</Text>
              <TextInput
                style={styles.input}
                value={shopData.businessHours}
                onChangeText={(text) => setShopData(prev => ({ ...prev, businessHours: text }))}
                placeholder="e.g., Mon-Fri 9AM-6PM, Sat 9AM-4PM"
              />
            </View>
            
            <View style={styles.inputGroup}>
              <Text style={styles.inputLabel}>Description</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={shopData.description}
                onChangeText={(text) => setShopData(prev => ({ ...prev, description: text }))}
                placeholder="Enter shop description"
                multiline={true}
                numberOfLines={4}
              />
            </View>

            <TouchableOpacity 
              style={[styles.updateButton, loading && styles.updateButtonDisabled]} 
              onPress={handleShopUpdate}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.updateButtonText}>Update Shop Info</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity 
              style={[styles.updateButton, { marginTop: 12 }, loading && styles.updateButtonDisabled]} 
              onPress={handleUploadShopPhoto}
              disabled={loading}
            >
              {loading ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.updateButtonText}>Upload Shop Photo</Text>
              )}
            </TouchableOpacity>
          </ScrollView>
        </View>
      </Modal>

      {/* Map Picker Modal */}
      <Modal
        visible={mapPickerVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setMapPickerVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalContent, { padding: 0, maxWidth: '95%', width: '95%' }]}>
            <View style={{ padding: 16, borderBottomWidth: 1, borderBottomColor: '#eee', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <Text style={styles.modalTitle}>Set Shop Location</Text>
              <TouchableOpacity onPress={() => setMapPickerVisible(false)}>
                <Ionicons name="close" size={24} color="#666" />
              </TouchableOpacity>
            </View>
            {isMapInitializing || !mapRegion ? (
              <View style={{ height: 400, alignItems: 'center', justifyContent: 'center' }}>
                <ActivityIndicator size="large" color="#3578C9" />
              </View>
            ) : (
              <MapView
                style={{ height: 400, width: '100%' }}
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
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', padding: 12 }}>
              <TouchableOpacity style={[styles.updateButton, { backgroundColor: '#eee' }]} onPress={() => setMapPickerVisible(false)}>
                <Text style={[styles.updateButtonText, { color: '#333' }]}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.updateButton, { marginLeft: 10 }]} onPress={confirmMapPick}>
                <Text style={styles.updateButtonText}>Use This Location</Text>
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
    marginRight: 15,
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
  errorBanner: {
    backgroundColor: '#ffebee',
    borderRadius: 8,
    padding: 10,
    marginBottom: 12,
    borderLeftWidth: 4,
    borderLeftColor: '#f44336',
  },
  errorBannerText: {
    color: '#c62828',
    fontSize: 13,
  },
  section: {
    marginBottom: 25,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#3578C9',
    marginBottom: 10,
    marginLeft: 5,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 12,
    elevation: 2,
    shadowColor: '#3578C9',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  settingItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 20,
  },
  settingLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  settingIcon: {
    fontSize: 24,
    marginRight: 15,
  },
  settingText: {
    flex: 1,
  },
  settingTitle: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
  },
  settingSubtitle: {
    fontSize: 14,
    color: '#666',
    marginTop: 2,
  },
  divider: {
    height: 1,
    backgroundColor: '#f0f0f0',
    marginLeft: 55,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 20,
    width: '90%',
    maxWidth: 400,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#3578C9',
  },
  inputGroup: {
    marginBottom: 15,
  },
  inputLabel: {
    fontSize: 16,
    fontWeight: '600',
    color: '#333',
    marginBottom: 8,
  },
  input: {
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    padding: 12,
    fontSize: 16,
    backgroundColor: '#f9f9f9',
  },
  passwordInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    padding: 12,
    backgroundColor: '#f9f9f9',
  },
  eyeIcon: {
    position: 'absolute',
    right: 10,
  },
  textArea: {
    minHeight: 80,
    textAlignVertical: 'top',
  },
  updateButton: {
    backgroundColor: '#3578C9',
    borderRadius: 8,
    padding: 15,
    alignItems: 'center',
    marginTop: 10,
  },
  updateButtonDisabled: {
    opacity: 0.6,
  },
  updateButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
}); 