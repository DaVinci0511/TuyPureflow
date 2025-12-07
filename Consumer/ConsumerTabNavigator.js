import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Dimensions, FlatList, Image, Modal, Button, TextInput, ActivityIndicator, AppState, RefreshControl } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { API_BASE_URL } from '../config/api';
import MapView, { Marker, Polyline, UrlTile, PROVIDER_DEFAULT } from 'react-native-maps';

const { width } = Dimensions.get('window');
const numColumns = 2;
const CARD_MARGIN = 16;
const CARD_WIDTH = (Dimensions.get('window').width - (numColumns + 1) * CARD_MARGIN) / numColumns;

export default function ConsumerTabNavigator({ user, navigation, selectedFilter, search }) {
  const [activeTab, setActiveTab] = useState('allShops');
  const [shops, setShops] = useState([]);
  const [filteredShops, setFilteredShops] = useState([]);
  const [addrCache, setAddrCache] = useState({}); // distributor_id -> { street, city, province, zip_code }
  const [isInitialized, setIsInitialized] = useState(false);
  const [userLocation, setUserLocation] = useState(null);
  const [nearbyShops, setNearbyShops] = useState([]);
  const [routeCoordinates, setRouteCoordinates] = useState([]);
  const [selectedShop, setSelectedShop] = useState(null);
  const [loading, setLoading] = useState(false);
  const [messageModalVisible, setMessageModalVisible] = useState(false);
  const [messageText, setMessageText] = useState('');
  const [messageLog, setMessageLog] = useState([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [sending, setSending] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  
  // Cache for shop enrichment data and fetch timing
  const enrichmentCacheRef = useRef({});
  const lastFetchTimeRef = useRef(0);
  const CACHE_DURATION = 60000; // 1 minute cache

  useEffect(() => {
    // Load shops immediately on mount with retry
    const initializeShops = async () => {
      let retries = 0;
      const maxRetries = 3;
      
      while (retries < maxRetries) {
        await fetchShops();
        if (shops.length > 0 || retries === maxRetries - 1) {
          break;
        }
        retries++;
        await new Promise(resolve => setTimeout(resolve, 1000)); // Wait 1 second before retry
      }
      setIsInitialized(true);
    };
    
    initializeShops();
    getUserLocation();
    
    // Set up real-time updates every 30 seconds
    const interval = setInterval(() => {
      fetchShops();
    }, 30000);
    
    return () => clearInterval(interval);
  }, []);

  // Force reload shops when app comes to foreground
  useEffect(() => {
    const handleAppStateChange = (nextAppState) => {
      if (nextAppState === 'active') {
        fetchShops();
      }
    };

    const subscription = AppState.addEventListener('change', handleAppStateChange);
    return () => subscription?.remove();
  }, []);

  // Force reload shops when component becomes active
  useEffect(() => {
    const handleFocus = () => {
      if (isInitialized) {
        fetchShops();
      }
    };
    
    // Add focus listener to reload shops when screen comes into focus
    const unsubscribe = navigation.addListener('focus', handleFocus);
    
    return unsubscribe;
  }, [navigation, isInitialized]);

  const fetchShops = async (isRefresh = false) => {
    try {
      if (isRefresh) {
        setRefreshing(true);
      }
      
      // Use cache if available and not refreshing
      const now = Date.now();
      if (!isRefresh && shops.length > 0 && (now - lastFetchTimeRef.current) < CACHE_DURATION) {
        console.log('Using cached shops data');
        if (isRefresh) {
          setRefreshing(false);
        }
        return;
      }
      
      console.log('Fetching shops...');
      const response = await fetch(`${API_BASE_URL}/all_shops_with_containers.php`);
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      const data = await response.json();
      console.log('Fetched shops response:', data);
      
      let shopsData = [];
      if (data.success && data.shops && data.shops.length > 0) {
        shopsData = data.shops;
      } else if (Array.isArray(data) && data.length > 0) {
        shopsData = data;
      }
      
      if (shopsData.length > 0) {
        // Update cache timestamp
        lastFetchTimeRef.current = now;
        
        // Show shops immediately with basic data
        setShops(shopsData);
        prefetchDistributorAddresses(shopsData);
        console.log(`Successfully loaded ${shopsData.length} shops`);
        
        // Enrich shops in background (non-blocking)
        enrichShopsWithFilterData(shopsData).then(enrichedShops => {
          setShops(enrichedShops);
        }).catch(error => {
          console.log('Error enriching shops (non-critical):', error);
          // Keep basic shops even if enrichment fails
        });
      } else {
        console.log('No shops found in response, keeping existing shops');
        // Never clear shops, keep existing ones
      }
    } catch (error) {
      console.log('Error fetching shops:', error);
      // Never clear shops on error, keep existing ones
      console.log('Keeping existing shops due to error');
    } finally {
      if (isRefresh) {
        setRefreshing(false);
      }
    }
  };

  // Enrich shops with data needed for filtering (optimized with batching)
  const enrichShopsWithFilterData = async (shopsList) => {
    // Calculate min_price from containers immediately (no API call needed)
    const shopsWithMinPrice = shopsList.map(shop => {
      let minPrice = null;
      if (shop.containers && Array.isArray(shop.containers) && shop.containers.length > 0) {
        const prices = shop.containers
          .map(c => {
            const price = parseFloat(c.price_with_container) || parseFloat(c.price) || 0;
            const refillPrice = parseFloat(c.price_refill) || parseFloat(c.refill_price) || parseFloat(c.Refill_Price) || 0;
            return price > 0 ? price : (refillPrice > 0 ? refillPrice : null);
          })
          .filter(p => p !== null && p > 0);
        minPrice = prices.length > 0 ? Math.min(...prices) : null;
      }
      
      // Check if open now (no API call needed)
      const now = new Date();
      const currentTime = now.getHours() * 100 + now.getMinutes(); // HHMM format
      let isOpenNow = false;
      if (shop.open_time && shop.close_time) {
        const openTime = parseTime(shop.open_time);
        const closeTime = parseTime(shop.close_time);
        isOpenNow = currentTime >= openTime && currentTime <= closeTime;
      }
      
      return {
        ...shop,
        min_price: minPrice,
        is_open_now: isOpenNow,
        average_rating: shop.average_rating || 0,
        total_sales: shop.total_sales || 0,
      };
    });
    
    // Batch fetch ratings and sales for all shops at once (if backend supports it)
    // Otherwise, fetch them in parallel but don't block UI
    const enrichmentPromises = shopsWithMinPrice.map(async (shop) => {
      try {
        // Fetch rating and sales in parallel for each shop
        const [ratingRes, salesRes] = await Promise.all([
          fetch(`${API_BASE_URL}/get_shop_rating.php?shop_id=${shop.shop_id}`).catch(() => null),
          fetch(`${API_BASE_URL}/get_shop_sales.php?shop_id=${shop.shop_id}`).catch(() => null)
        ]);
        
        let avgRating = shop.average_rating || 0;
        let totalSales = shop.total_sales || 0;
        
        if (ratingRes && ratingRes.ok) {
          try {
            const ratingData = await ratingRes.json();
            avgRating = ratingData.success ? (ratingData.average_rating || 0) : 0;
          } catch (e) {
            console.log(`Error parsing rating for shop ${shop.shop_id}`);
          }
        }
        
        if (salesRes && salesRes.ok) {
          try {
            const salesData = await salesRes.json();
            totalSales = salesData.success ? (salesData.total_revenue || 0) : 0;
          } catch (e) {
            console.log(`Error parsing sales for shop ${shop.shop_id}`);
          }
        }
        
        return {
          ...shop,
          average_rating: avgRating,
          total_sales: totalSales,
        };
      } catch (error) {
        console.log(`Error enriching shop ${shop.shop_id}:`, error);
        return shop; // Return shop with existing data if enrichment fails
      }
    });
    
    const enriched = await Promise.all(enrichmentPromises);
    return enriched;
  };
  
  const parseTime = (timeStr) => {
    if (!timeStr) return 0;
    const parts = timeStr.split(':');
    if (parts.length >= 2) {
      return parseInt(parts[0]) * 100 + parseInt(parts[1]);
    }
    return 0;
  };

  const prefetchDistributorAddresses = async (shopsList) => {
    try {
      const ids = Array.from(new Set(shopsList.map(s => s.distributor_id).filter(Boolean)));
      const updates = {};
      await Promise.all(ids.map(async (id) => {
        if (addrCache[id]) return;
        try {
          const res = await fetch(`${API_BASE_URL}/get_distributor_address.php?distributor_id=${id}`);
          const json = await res.json();
          if (json.success && json.address) {
            updates[id] = json.address;
          }
        } catch (_) {}
      }));
      if (Object.keys(updates).length > 0) {
        setAddrCache(prev => ({ ...prev, ...updates }));
      }
    } catch (_) {}
  };

  const getUserLocation = async () => {
    let { status } = await Location.requestForegroundPermissionsAsync();
    if (status !== 'granted') {
      return;
    }

    let location = await Location.getCurrentPositionAsync({});
    const { latitude, longitude } = location.coords;
    setUserLocation({ latitude, longitude });
    
    findNearbyShops(latitude, longitude);
  };

  const findNearbyShops = async (userLat, userLon) => {
    const response = await fetch(`${API_BASE_URL}/all_shops_with_containers.php`);
    const data = await response.json();
    
    if (Array.isArray(data)) {
      const nearby = data.filter(shop => {
        if (!shop.latitude || !shop.longitude) return false;
        
        const distance = calculateDistance(
          userLat, userLon,
          parseFloat(shop.latitude),
          parseFloat(shop.longitude)
        );
        
        return distance <= 50; // Within 50km
      });
      
      setNearbyShops(nearby);
    } else if (data.success && data.shops) {
      const nearby = data.shops.filter(shop => {
        if (!shop.latitude || !shop.longitude) return false;
        
        const distance = calculateDistance(
          userLat, userLon,
          parseFloat(shop.latitude),
          parseFloat(shop.longitude)
        );
        
        return distance <= 50; // Within 50km
      });
      
      setNearbyShops(nearby);
    }
  };

  const calculateDistance = (lat1, lon1, lat2, lon2) => {
    const R = 6371; // Earth's radius in km
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
              Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
              Math.sin(dLon/2) * Math.sin(dLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
    return R * c;
  };

  const getRouteToShop = async (shop) => {
    if (!userLocation || !shop.latitude || !shop.longitude) return;
    
    try {
      const { latitude: currLat, longitude: currLon } = userLocation;
      const destLat = parseFloat(shop.latitude);
      const destLon = parseFloat(shop.longitude);
      
      const url = `https://router.project-osrm.org/route/v1/driving/${currLon},${currLat};${destLon},${destLat}?overview=full&geometries=geojson&steps=true`;
      
      const response = await fetch(url);
      const data = await response.json();
      
      if (data.routes && data.routes[0]) {
        const coordinates = data.routes[0].geometry.coordinates.map(coord => ({
          latitude: coord[1],
          longitude: coord[0]
        }));
        setRouteCoordinates(coordinates);
        setSelectedShop(shop);
      }
    } catch (error) {
      console.log('Error getting route:', error);
    }
  };

  // Filter shops based on selectedFilter and search
  useEffect(() => {
    let filtered = [...shops];
    
    // Apply search filter
    if (search && search.trim() !== '') {
      const searchLower = search.toLowerCase().trim();
      filtered = filtered.filter(shop => 
        shop.shop_name?.toLowerCase().includes(searchLower) ||
        shop.name?.toLowerCase().includes(searchLower) ||
        shop.business_name?.toLowerCase().includes(searchLower)
      );
    }
    
    // Apply selected filter
    if (selectedFilter) {
      switch (selectedFilter) {
        case 'highest_sale':
          filtered.sort((a, b) => (b.total_sales || 0) - (a.total_sales || 0));
          break;
        case 'top_rated':
          filtered.sort((a, b) => (b.average_rating || 0) - (a.average_rating || 0));
          break;
        case 'open_now':
          filtered = filtered.filter(shop => shop.is_open_now === true);
          break;
        case 'most_affordable':
          filtered = filtered.filter(shop => shop.min_price !== null);
          filtered.sort((a, b) => (a.min_price || Infinity) - (b.min_price || Infinity));
          break;
        default:
          break;
      }
    }
    
    setFilteredShops(filtered);
  }, [shops, selectedFilter, search]);

  const renderAllShops = () => {
    console.log('Rendering shops:', filteredShops.length, 'Initialized:', isInitialized);
    
    if (!isInitialized) {
      return (
        <View style={styles.tabContent}>
          <View style={styles.emptyContainer}>
            <ActivityIndicator size="large" color="#3FE0E8" />
            <Text style={styles.emptyText}>Loading shops...</Text>
          </View>
        </View>
      );
    }
    
    if (filteredShops.length === 0) {
      return (
        <View style={styles.tabContent}>
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyText}>No shops found</Text>
            <TouchableOpacity style={styles.retryButton} onPress={fetchShops}>
              <Text style={styles.retryButtonText}>Refresh</Text>
            </TouchableOpacity>
            <TouchableOpacity style={[styles.retryButton, { marginTop: 10, backgroundColor: '#4CAF50' }]} onPress={() => {
              setIsInitialized(false);
              fetchShops();
              setTimeout(() => setIsInitialized(true), 1000);
            }}>
              <Text style={styles.retryButtonText}>Force Reload</Text>
            </TouchableOpacity>
          </View>
        </View>
      );
    }
    
    return (
      <View style={styles.tabContent}>
        <FlatList
          data={filteredShops}
          keyExtractor={shop => String(shop.shop_id)}
          renderItem={({ item: shop }) => (
            <View style={styles.shopCard}>
              <View style={styles.shopCardTop}>
                {shop.logo_image_base64 && shop.logo_image_base64.trim() !== '' ? (
                  <Image 
                    source={{ uri: `data:image/jpeg;base64,${shop.logo_image_base64}` }} 
                    style={styles.shopLogo} 
                    resizeMode="cover" 
                  />
                ) : shop.logo_image_path && shop.logo_image_path.trim() !== '' ? (
                  <Image 
                    source={{ uri: `${API_BASE_URL}/${shop.logo_image_path}` }} 
                    style={styles.shopLogo} 
                    resizeMode="cover" 
                  />
                ) : shop.shop_image_base64 && shop.shop_image_base64.trim() !== '' ? (
                  <Image 
                    source={{ uri: `data:image/jpeg;base64,${shop.shop_image_base64}` }} 
                    style={styles.shopLogo} 
                    resizeMode="cover" 
                  />
                ) : shop.shop_image_path && shop.shop_image_path.trim() !== '' ? (
                  <Image 
                    source={{ uri: `${API_BASE_URL}/${shop.shop_image_path}` }} 
                    style={styles.shopLogo} 
                    resizeMode="cover" 
                  />
                ) : (
                  <Image source={require('../assets/Gallons.jpg')} style={styles.shopLogo} resizeMode="contain" />
                )}
                <Text style={styles.shopName} numberOfLines={2}>{shop.shop_name}</Text>
              </View>
              
              <TouchableOpacity 
                style={styles.visitShopButton}
                onPress={() => navigation.navigate('ShopDetail', { shop, user })}
                activeOpacity={0.8}
              >
                <Text style={styles.visitShopButtonText}>Visit Shop</Text>
              </TouchableOpacity>
            </View>
          )}
          numColumns={2}
          columnWrapperStyle={numColumns > 1 ? { justifyContent: 'space-between' } : null}
          contentContainerStyle={styles.gridContainer}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => fetchShops(true)}
              colors={['#3FE0E8']}
              tintColor="#3FE0E8"
            />
          }
        />
      </View>
    );
  };

  const renderNearbyShops = () => {
    if (!userLocation) {
      return (
        <View style={styles.noLocationContainer}>
          <Ionicons name="location-outline" size={50} color="#666" />
          <Text style={styles.noLocationText}>Location access required</Text>
          <Text style={styles.noLocationSubtext}>
            Please enable location services to see nearby shops
          </Text>
        </View>
      );
    }

    // Create Leaflet map HTML
    const mapHTML = `
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1.0">
        <title>Nearby Shops Map</title>
        <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
        <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
        <style>
          body { margin: 0; padding: 0; }
          #map { height: 100vh; width: 100%; }
        </style>
      </head>
      <body>
        <div id="map"></div>
        <script>
          // Initialize map
          const map = L.map('map').setView([${userLocation.latitude}, ${userLocation.longitude}], 13);
          
          // Add OpenStreetMap tiles
          L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            attribution: '© OpenStreetMap contributors'
          }).addTo(map);
          
          // Add user location marker
          const userIcon = L.divIcon({
            className: 'user-location-marker',
            html: '<div style="background-color: #3FE0E8; width: 20px; height: 20px; border-radius: 50%; border: 3px solid white; box-shadow: 0 2px 4px rgba(0,0,0,0.3);"></div>',
            iconSize: [20, 20],
            iconAnchor: [10, 10]
          });
          
          L.marker([${userLocation.latitude}, ${userLocation.longitude}], { icon: userIcon })
            .addTo(map)
            .bindPopup('<b>Your Location</b>');
          
           // Add shop markers - fetch shops with coordinates
           fetch('${API_BASE_URL}/all_shops_with_containers.php')
            .then(response => response.json())
            .then(data => {
              const shops = Array.isArray(data) ? data : (data.success ? data.shops : []);
              if (Array.isArray(shops)) {
                shops.forEach((shop, index) => {
                  if (shop.latitude && shop.longitude) {
                    const distance = calculateDistance(${userLocation.latitude}, ${userLocation.longitude}, parseFloat(shop.latitude), parseFloat(shop.longitude));
                    const isNearby = distance <= 50;
                    
                    const shopIcon = L.divIcon({
                      className: 'shop-marker',
                      html: \`<div style="background-color: \${isNearby ? '#FF6B6B' : '#4CAF50'}; width: 20px; height: 20px; border-radius: 50%; border: 3px solid white; box-shadow: 0 2px 6px rgba(0,0,0,0.4); display: flex; align-items: center; justify-content: center; font-size: 12px; color: white; font-weight: bold;">\${isNearby ? '📍' : '🏪'}</div>\`,
                      iconSize: [20, 20],
                      iconAnchor: [10, 10]
                    });
                    
                    L.marker([parseFloat(shop.latitude), parseFloat(shop.longitude)], { icon: shopIcon })
                      .addTo(map)
                      .bindPopup(\`
                        <div style="min-width: 200px;">
                          <b style="color: #333; font-size: 14px;">\${shop.shop_name}</b><br>
                          <span style="color: #666; font-size: 12px;">\${shop.address || 'No address'}</span><br>
                          <span style="color: #666; font-size: 12px;">\${shop.city ? shop.city + ', ' : ''}\${shop.province || ''}</span><br>
                          <small style="color: \${isNearby ? '#FF6B6B' : '#4CAF50'}; font-weight: bold;">Distance: \${distance.toFixed(1)} km \${isNearby ? '(Nearby)' : '(Further away)'}</small>
                        </div>
                      \`);
                  }
                });
              }
            });
          
          // Calculate distance function
          function calculateDistance(lat1, lon1, lat2, lon2) {
            const R = 6371;
            const dLat = (lat2 - lat1) * Math.PI / 180;
            const dLon = (lon2 - lon1) * Math.PI / 180;
            const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
                      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
                      Math.sin(dLon/2) * Math.sin(dLon/2);
            const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
            return R * c;
          }
        </script>
      </body>
      </html>
    `;

    return (
      <View style={styles.tabContent}>
        <View style={styles.mapContainer}>
          <MapView
            provider={PROVIDER_DEFAULT}
            style={styles.map}
            initialRegion={{
              latitude: userLocation.latitude,
              longitude: userLocation.longitude,
              latitudeDelta: 0.05,
              longitudeDelta: 0.05,
            }}
          >
            <UrlTile urlTemplate="https://a.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png" maximumZ={19} tileSize={256} />
            <Marker coordinate={userLocation} title="You" />
            {shops.filter(s => s.latitude && s.longitude).map((shop, idx) => (
              <Marker
                key={shop.shop_id || idx}
                coordinate={{ latitude: parseFloat(shop.latitude), longitude: parseFloat(shop.longitude) }}
                title={shop.shop_name}
                description={(addrCache[shop.distributor_id]?.city || shop.city) || ''}
                onPress={() => getRouteToShop(shop)}
              />
            ))}
            {routeCoordinates.length > 1 && (
              <Polyline coordinates={routeCoordinates} strokeColor="#3578C9" strokeWidth={4} />
            )}
          </MapView>
        </View>
        
        {/* All shops list */}
        <View style={styles.nearbyList}>
          <Text style={styles.nearbyTitle}>All Shops ({shops.length}) - Nearby: {nearbyShops.length}</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false}>
            {(() => {
              // Compute distance for each shop then sort ascending (nearest first)
              const shopsWithDistance = shops
                .filter(shop => shop.latitude && shop.longitude)
                .map(shop => ({
                  ...shop,
                  __distance: calculateDistance(
                    userLocation.latitude, userLocation.longitude,
                    parseFloat(shop.latitude), parseFloat(shop.longitude)
                  ),
                }))
                .sort((a, b) => a.__distance - b.__distance);

              return shopsWithDistance.map((shop, index) => {
              if (!shop.latitude || !shop.longitude) {
                console.log('Shop without coordinates:', shop.shop_name);
                return null;
              }
              
                const distance = shop.__distance;
              const isNearby = distance <= 10;
              
                return (
                  <TouchableOpacity
                    key={shop.shop_id || index}
                    style={[styles.nearbyShopCard, isNearby && styles.nearbyShopCardHighlighted]}
                    onPress={() => {
                      getRouteToShop(shop);
                      navigation.navigate('ShopDetail', { shop, user });
                    }}
                  >
                    <View style={styles.rankBadge}><Text style={styles.rankText}>{index + 1}</Text></View>
                    <Text style={styles.nearbyShopName}>{shop.shop_name}</Text>
                    <Text style={styles.nearbyShopAddress}>{(() => {
                      const addr = addrCache[shop.distributor_id];
                      if (addr && (addr.street || addr.city || addr.province)) {
                        const line = [addr.street, addr.city, addr.province].filter(Boolean).join(', ');
                        return line || 'Address not available';
                      }
                      if (shop.address && shop.address.trim() !== '') return shop.address;
                      const fallback = [shop.city, shop.province].filter(Boolean).join(', ');
                      return fallback || 'Address not available';
                    })()}</Text>
                    <Text style={[styles.nearbyShopDistance, isNearby && styles.nearbyShopDistanceHighlighted]}>
                      {distance.toFixed(1)} km away {isNearby ? '📍' : '🏪'}
                    </Text>
                  </TouchableOpacity>
                );
              });
            })()}
          </ScrollView>
        </View>
      </View>
    );
  };

  const openMessageModal = (shop) => {
    setSelectedShop(shop);
    setMessageModalVisible(true);
    setMessageLog([]);
    setLoadingMessages(true);
    
    // Fetch messages for this shop
    fetchMessages(shop.distributor_id);
  };

  const fetchMessages = async (distributorId) => {
    try {
      const response = await fetch(`${API_BASE_URL}/get_messages.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          consumer_id: user.consumer_id,
          distributor_id: distributorId
        })
      });
      
      const data = await response.json();
      if (data.success) {
        setMessageLog(data.messages || []);
      }
    } catch (error) {
      console.log('Error fetching messages:', error);
    } finally {
      setLoadingMessages(false);
    }
  };

  const handleSendMessage = async () => {
    if (!user || !selectedShop || !messageText.trim()) return;
    setSending(true);

    try {
      const response = await fetch(`${API_BASE_URL}/send_message.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          consumer_id: user.consumer_id,
          distributor_id: selectedShop.distributor_id,
          message: messageText,
          sender: 'consumer'
        })
      });

      const data = await response.json();
      if (data.success) {
        setMessageText('');
        fetchMessages(selectedShop.distributor_id);
      } else {
        console.log('Send message error:', data.error);
      }
    } catch (error) {
      console.log('Send message error:', error);
    }
    setSending(false);
  };

  return (
    <View style={styles.container}>
      {/* Tab Content */}
      {activeTab === 'allShops' ? renderAllShops() : renderNearbyShops()}

      {/* Bottom Tab Menu */}
      <View style={styles.tabMenu}>
        <TouchableOpacity
          style={[styles.tab, activeTab === 'allShops' && styles.activeTab]}
          onPress={() => setActiveTab('allShops')}
        >
          <Ionicons 
            name="storefront-outline" 
            size={20} 
            color={activeTab === 'allShops' ? '#3FE0E8' : '#666'} 
          />
          <Text style={[styles.tabText, activeTab === 'allShops' && styles.activeTabText]}>
            All Shops
          </Text>
        </TouchableOpacity>
        
        <TouchableOpacity
          style={[styles.tab, activeTab === 'nearby' && styles.activeTab]}
          onPress={() => setActiveTab('nearby')}
        >
          <Ionicons 
            name="location-outline" 
            size={20} 
            color={activeTab === 'nearby' ? '#3FE0E8' : '#666'} 
          />
          <Text style={[styles.tabText, activeTab === 'nearby' && styles.activeTabText]}>
            Nearby Me
          </Text>
        </TouchableOpacity>
      </View>
      
      {/* Message Modal */}
      <Modal
        visible={messageModalVisible}
        transparent
        animationType="slide"
        onRequestClose={() => setMessageModalVisible(false)}
      >
        <View style={styles.modalBg}>
          <View style={styles.modalCard}>
            <Text style={styles.modalTitle}>Message {selectedShop?.shop_name}</Text>
            {loadingMessages ? (
              <ActivityIndicator size="large" color="#007AFF" />
            ) : (
              <FlatList
                data={messageLog}
                keyExtractor={item => String(item.id)}
                renderItem={({ item }) => (
                  <View style={[styles.logMsg, item.sender === 'consumer' ? styles.logMsgRight : styles.logMsgLeft]}>
                    <Text style={{ color: '#222' }}>{item.message}</Text>
                    <Text style={styles.logTime}>{item.sent_at ? new Date(item.sent_at).toLocaleString() : ''}</Text>
                  </View>
                )}
                contentContainerStyle={styles.logContainer}
              />
            )}
            <View style={styles.inputRow}>
              <TextInput
                style={styles.input}
                value={messageText}
                onChangeText={setMessageText}
                placeholder="Type your message..."
                editable={!sending}
              />
              <Button title={sending ? 'Sending...' : 'Send'} onPress={handleSendMessage} disabled={sending || !messageText.trim()} />
            </View>
            <Button title="Close" onPress={() => setMessageModalVisible(false)} />
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f5f5f5',
  },
  tabMenu: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderTopWidth: 1,
    borderTopColor: '#eee',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
  },
  tab: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 10,
    paddingHorizontal: 10,
  },
  activeTab: {
    borderTopWidth: 2,
    borderTopColor: '#3FE0E8',
  },
  tabText: {
    marginLeft: 8,
    fontSize: 16,
    color: '#666',
    fontWeight: '500',
  },
  activeTabText: {
    color: '#3FE0E8',
    fontWeight: 'bold',
  },
  tabContent: {
    flex: 1,
    paddingBottom: 0,
  },
  shopCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    padding: 15,
    marginHorizontal: 15,
    marginVertical: 5,
    borderRadius: 10,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
  },
  shopInfo: {
    flex: 1,
  },
  shopName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 4,
  },
  shopAddress: {
    fontSize: 14,
    color: '#666',
    marginBottom: 2,
  },
  shopPhone: {
    fontSize: 14,
    color: '#666',
    marginBottom: 2,
  },
  shopDistance: {
    fontSize: 12,
    color: '#999',
  },
  mapContainer: {
    flex: 1,
    height: 400,
  },
  map: {
    flex: 1,
    height: 400,
  },
  nearbyList: {
    backgroundColor: '#fff',
    padding: 15,
    borderTopWidth: 1,
    borderTopColor: '#eee',
  },
  nearbyTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 10,
  },
  nearbyShopCard: {
    backgroundColor: '#f8f9fa',
    padding: 16,
    marginRight: 10,
    borderRadius: 8,
    minWidth: 220,
    paddingLeft: 44,
  },
  rankBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: '#3578C9',
    borderRadius: 14,
    minWidth: 28,
    height: 28,
    paddingHorizontal: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 14,
  },
  nearbyShopName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 4,
  },
  nearbyShopAddress: {
    fontSize: 12,
    color: '#666',
    marginBottom: 4,
  },
  nearbyShopDistance: {
    fontSize: 13,
    color: '#666',
  },
  nearbyShopCardHighlighted: {
    backgroundColor: '#e8f5e8',
    borderWidth: 1,
    borderColor: '#4CAF50',
  },
  nearbyShopDistanceHighlighted: {
    color: '#4CAF50',
    fontWeight: 'bold',
  },
  noLocationContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  noLocationText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#333',
    marginTop: 15,
    marginBottom: 5,
  },
   noLocationSubtext: {
     fontSize: 14,
     color: '#666',
     textAlign: 'center',
   },
   emptyContainer: {
     flex: 1,
     justifyContent: 'center',
     alignItems: 'center',
     padding: 20,
   },
   emptyText: {
     fontSize: 18,
     fontWeight: 'bold',
     color: '#333',
     marginBottom: 20,
   },
   retryButton: {
     backgroundColor: '#3FE0E8',
     paddingHorizontal: 20,
     paddingVertical: 10,
     borderRadius: 8,
   },
   retryButtonText: {
     color: '#fff',
     fontSize: 16,
     fontWeight: 'bold',
   },
  // Shop card styles
  shopCard: {
    width: CARD_WIDTH,
    backgroundColor: '#fff',
    borderRadius: 16,
    padding: 20,
    marginBottom: 12,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.15,
    shadowRadius: 6,
    alignItems: 'center',
    minHeight: 220,
    flexDirection: 'column',
    justifyContent: 'space-between',
  },
  shopCardTop: {
    width: '100%',
    alignItems: 'center',
    flex: 1,
  },
  shopLogo: {
    width: '100%',
    height: 120,
    borderRadius: 12,
    marginBottom: 12,
    alignSelf: 'center',
    backgroundColor: '#f0f0f0',
  },
  shopName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#333',
    textAlign: 'center',
    marginBottom: 6,
    minHeight: 44,
    width: '100%',
  },
  visitShopButton: {
    backgroundColor: '#3FE0E8',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 25,
    elevation: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.2,
    shadowRadius: 5,
    minWidth: 120,
    borderWidth: 2,
    borderColor: '#2BC4D1',
    alignSelf: 'center',
    marginTop: 'auto',
  },
  visitShopButtonText: {
    color: '#fff',
    fontSize: 15,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  containerType: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    marginBottom: 12,
  },
  gridContainer: {
    paddingTop: 16,
    paddingHorizontal: 16,
    paddingBottom: 8,
  },
  // Message modal styles
  modalBg: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 20,
    width: '90%',
    maxHeight: '80%',
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    marginBottom: 15,
    textAlign: 'center',
  },
  logContainer: {
    paddingVertical: 10,
  },
  logMsg: {
    padding: 10,
    marginVertical: 5,
    borderRadius: 8,
    maxWidth: '80%',
  },
  logMsgRight: {
    backgroundColor: '#3FE0E8',
    alignSelf: 'flex-end',
  },
  logMsgLeft: {
    backgroundColor: '#f0f0f0',
    alignSelf: 'flex-start',
  },
  logTime: {
    fontSize: 12,
    color: '#666',
    marginTop: 5,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 15,
  },
  input: {
    flex: 1,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 8,
    padding: 10,
    marginRight: 10,
  },
});
