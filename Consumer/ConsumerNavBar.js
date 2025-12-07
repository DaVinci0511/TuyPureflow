import React, { useEffect, useState } from 'react';
import { View, Text, Image, StyleSheet, ScrollView, TouchableOpacity, TextInput, useWindowDimensions, Platform, Alert, AppState } from 'react-native';
import { Ionicons, FontAwesome, FontAwesome5, Entypo } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import { CartContext } from './CartContext';
import { useContext } from 'react';

import { API_BASE_URL } from '../config/api';

export default function ConsumerNavBar({ search, setSearch, user, selectedFilter, setSelectedFilter }) {
  const navigation = useNavigation();
  const { cartItems } = useContext(CartContext);
  const { width } = useWindowDimensions();
  const isTablet = width > 600;
  const [language, setLanguage] = useState('English');
  const consumer_id = user?.consumer_id;
  const [profilePic, setProfilePic] = useState(null);
  const [profilePicTimestamp, setProfilePicTimestamp] = useState(Date.now());
  const [imageError, setImageError] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);

  // Debug logs
  console.log('ConsumerNavBar user:', user);
  console.log('ConsumerNavBar consumer_id:', consumer_id);

  useEffect(() => {
    console.log('ConsumerNavBar useEffect triggered with consumer_id:', consumer_id);
    if (!consumer_id) {
      console.warn('ConsumerNavBar: No consumer_id provided. Falling back to default icon.');
      setProfilePic(null);
      return;
    }
    
    // Add a small delay to ensure the component is fully mounted
    const fetchProfile = async () => {
      try {
        console.log('ConsumerNavBar: Fetching profile for consumer_id:', consumer_id);
        const response = await fetch(`${API_BASE_URL}/get_consumer_profile.php?consumer_id=${consumer_id}`);
        const data = await response.json();
        console.log('ConsumerNavBar profile data:', data);
        
        if (data.success && data.user && data.user.profile_pic) {
          console.log('ConsumerNavBar: Setting profile pic:', data.user.profile_pic);
          setProfilePic(data.user.profile_pic);
          setProfilePicTimestamp(Date.now());
          setImageError(false);
        } else {
          console.warn('ConsumerNavBar: No profile_pic found in backend response. Falling back to default icon.');
          setProfilePic(null);
        }
      } catch (err) {
        console.warn('ConsumerNavBar: Error fetching profile:', err);
        setProfilePic(null);
      }
    };
    
    fetchProfile();
  }, [consumer_id]);

  // Fetch unread notification count
  useEffect(() => {
    if (user?.consumer_id) {
      fetchUnreadCount();
    }
  }, [user]);

  // Refresh profile picture and notifications when app comes back into focus
  useEffect(() => {
    const handleAppStateChange = (nextAppState) => {
      if (nextAppState === 'active' && consumer_id) {
        console.log('ConsumerNavBar: App became active, refreshing profile picture and notifications');
        // Force refresh by updating timestamp
        setProfilePicTimestamp(Date.now());
        // Check for new notifications
        fetchUnreadCount();
      }
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => subscription?.remove();
  }, [consumer_id, user?.consumer_id]);

  const fetchUnreadCount = async () => {
    try {
              const response = await fetch(`${API_BASE_URL}/get_notifications.php?consumer_id=${user.consumer_id}`);
      const data = await response.json();
      
      if (data.success) {
        const unread = data.notifications.filter(n => n.status === 'Unread').length;
        setUnreadCount(unread);
      }
    } catch (error) {
      console.log('Error fetching unread count:', error);
    }
  };

  const imageUrl = profilePic
    ? (profilePic.startsWith('/')
        ? `${API_BASE_URL}${profilePic}?${profilePicTimestamp}`
        : `${API_BASE_URL}/${profilePic}?${profilePicTimestamp}`)
    : null;
  console.log('ConsumerNavBar - ProfilePic:', profilePic);
  console.log('ConsumerNavBar - ImageUrl:', imageUrl);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'left', 'right']}>
      <View style={styles.bg}>
        {/* Top Navbar */}
        <View style={[styles.responsiveContainer, isTablet && styles.responsiveContainerTablet]}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={[styles.topNavBar, isTablet && styles.topNavBarTablet, isTablet && styles.topNavBarTabletPad]}>
            <TouchableOpacity style={styles.navBtn} onPress={() => navigation.navigate('Home')}><Text style={styles.navBtnActive}>Home</Text></TouchableOpacity>
            <TouchableOpacity style={styles.navBtn} onPress={() => navigation.navigate('Services')}>
              <Text style={styles.navBtnText}>Services</Text>
              <Entypo name="chevron-down" size={16} color="#888" style={{ marginLeft: 2 }} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.navBtn} onPress={() => navigation.navigate('AboutUs')}><Text style={styles.navBtnText}>About Us</Text></TouchableOpacity>
            <TouchableOpacity style={styles.navBtn} onPress={() => navigation.navigate('ContactUs')}><Text style={styles.navBtnText}>Contact Us</Text></TouchableOpacity>
            <TouchableOpacity style={styles.navBtn}>
              <FontAwesome name="globe" size={16} color="#3FE0E8" />
              <Text style={[styles.navBtnText, { marginLeft: 3 }]}>{language}</Text>
              <Entypo name="chevron-down" size={16} color="#888" style={{ marginLeft: 2 }} />
            </TouchableOpacity>
            <TouchableOpacity style={styles.navBtn} onPress={() => navigation.navigate('Notification', { user })}>
              <Ionicons name="notifications" size={18} color="#3FE0E8" />
              {unreadCount > 0 && <View style={styles.notificationBadge}><Text style={styles.notificationBadgeText}>{unreadCount}</Text></View>}
              <Text style={[styles.navBtnText, { color: '#3FE0E8', marginLeft: 3 }]}>Notification</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.userWrap} onPress={() => {
              // Always navigate to Profile, let ProfileScreen handle user data validation
              navigation.navigate('Profile', { user });
            }}>
              {imageUrl ? (
                <Image 
                  source={{ uri: imageUrl }} 
                  style={styles.userCircle}
                  onError={() => {
                    console.log('NavBar profile pic load error');
                    setImageError(true);
                  }}
                />
              ) : (
                <View style={styles.userCircle}>
                  <Ionicons name="person" size={20} color="#3578C9" />
                </View>
              )}
              <Text style={styles.userName}>Profile</Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
        {/* Logo and Search Bar */}
        <View style={[styles.responsiveContainer, isTablet && styles.responsiveContainerTablet]}>
          <View style={[styles.header, isTablet && styles.headerTablet, isTablet && styles.headerTabletPad]}>
            <Image source={require('../assets/Icon1.png')} style={styles.logo} resizeMode="contain" />
            <TextInput
              style={styles.searchBar}
              placeholder="Search for water station"
              placeholderTextColor="#aaa"
              value={search}
              onChangeText={setSearch}
            />
            <TouchableOpacity style={styles.iconBtn} onPress={() => navigation.navigate('Cart')}>
              <FontAwesome5 name="shopping-cart" size={18} color="#3FE0E8" />
              {cartItems.length > 0 && <View style={styles.cartBadge}><Text style={styles.cartBadgeText}>{cartItems.length}</Text></View>}
            </TouchableOpacity>
          </View>
        </View>
        {/* Filter Options */}
        <View style={[styles.responsiveContainer, isTablet && styles.responsiveContainerTablet]}>
          <ScrollView 
            horizontal 
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.filterContainer}
          >
            <TouchableOpacity 
              style={[styles.filterButton, selectedFilter === 'highest_sale' && styles.filterButtonActive]}
              onPress={() => setSelectedFilter && setSelectedFilter('highest_sale')}
            >
              <Text style={[styles.filterText, selectedFilter === 'highest_sale' && styles.filterTextActive]}>
                Highest Sale
              </Text>
            </TouchableOpacity>
            <TouchableOpacity 
              style={[styles.filterButton, selectedFilter === 'top_rated' && styles.filterButtonActive]}
              onPress={() => setSelectedFilter && setSelectedFilter('top_rated')}
            >
              <Text style={[styles.filterText, selectedFilter === 'top_rated' && styles.filterTextActive]}>
                Top Rated
              </Text>
            </TouchableOpacity>
            <TouchableOpacity 
              style={[styles.filterButton, selectedFilter === 'open_now' && styles.filterButtonActive]}
              onPress={() => setSelectedFilter && setSelectedFilter('open_now')}
            >
              <Text style={[styles.filterText, selectedFilter === 'open_now' && styles.filterTextActive]}>
                Open Now
              </Text>
            </TouchableOpacity>
            <TouchableOpacity 
              style={[styles.filterButton, selectedFilter === 'most_affordable' && styles.filterButtonActive]}
              onPress={() => setSelectedFilter && setSelectedFilter('most_affordable')}
            >
              <Text style={[styles.filterText, selectedFilter === 'most_affordable' && styles.filterTextActive]}>
                Most Affordable
              </Text>
            </TouchableOpacity>
          </ScrollView>
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    backgroundColor: '#fff',
  },
  bg: {
    backgroundColor: '#fff',
  },
  responsiveContainer: {
    width: '100%',
    alignSelf: 'stretch',
  },
  responsiveContainerTablet: {
    maxWidth: 900,
    alignSelf: 'center',
  },
  topNavBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingTop: 8,
    paddingBottom: 2,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  topNavBarTablet: {
    justifyContent: 'center',
    paddingTop: 2,
    paddingBottom: 2,
  },
  topNavBarTabletPad: {
    paddingTop: 24,
  },
  navBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    marginRight: 16,
    paddingVertical: 2,
  },
  navBtnText: {
    color: '#888',
    fontSize: 16,
  },
  navBtnActive: {
    color: '#3FE0E8',
    fontSize: 16,
    fontWeight: 'bold',
    textDecorationLine: 'underline',
  },
  notifDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#ff3b30',
    position: 'absolute',
    top: 0,
    right: -6,
    borderWidth: 1,
    borderColor: '#fff',
  },
  userWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 10,
  },
  userCircle: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#f0f0f0',
    marginRight: 5,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#3578C9',
  },
  userName: {
    color: '#888',
    fontSize: 16,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
    backgroundColor: '#fff',
  },
  headerTablet: {
    justifyContent: 'center',
    paddingTop: 6,
    paddingBottom: 6,
  },
  headerTabletPad: {
    paddingTop: 16,
  },
  logo: {
    width: 90,
    height: 40,
    marginRight: 10,
  },
  searchBar: {
    flex: 1,
    backgroundColor: '#f4f7fb',
    borderRadius: 20,
    paddingVertical: 10,
    paddingHorizontal: 18,
    fontSize: 16,
    color: '#222',
    borderWidth: 1,
    borderColor: '#e0e0e0',
  },

  iconBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    marginLeft: 10,
  },
  iconLabel: {
    color: '#3FE0E8',
    fontSize: 15,
    marginLeft: 3,
  },
  cartBadge: {
    position: 'absolute',
    right: -5,
    top: -5,
    backgroundColor: 'red',
    borderRadius: 10,
    width: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  cartBadgeText: {
    color: 'white',
    fontSize: 12,
    fontWeight: 'bold',
  },
  navbar: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 60,
    backgroundColor: '#fff',
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  profilePicContainer: {
    marginRight: 12,
  },
  profilePic: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#eee',
  },
  navbarTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#3578C9',
    flex: 1,
  },
  notificationBadge: {
    position: 'absolute',
    right: -10,
    top: -5,
    backgroundColor: 'red',
    borderRadius: 10,
    width: 20,
    height: 20,
    justifyContent: 'center',
    alignItems: 'center',
  },
  notificationBadgeText: {
    color: 'white',
    fontSize: 12,
    fontWeight: 'bold',
  },
  filterContainer: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 8,
  },
  filterButton: {
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    backgroundColor: '#f0f0f0',
    marginRight: 8,
  },
  filterButtonActive: {
    backgroundColor: '#3FE0E8',
  },
  filterText: {
    fontSize: 14,
    color: '#666',
    fontWeight: '500',
  },
  filterTextActive: {
    color: '#fff',
    fontWeight: '600',
  },
}); 