import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Dimensions, RefreshControl, Platform, ActivityIndicator, Alert, Modal, Pressable, Animated, Easing, BackHandler, Image, AppState } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from '@react-navigation/native';
import { Ionicons } from '@expo/vector-icons';
import { API_BASE_URL } from '../config/api';
import Svg, { Circle, Path, G, Text as SvgText, Defs, LinearGradient as SvgLinearGradient, RadialGradient as SvgRadialGradient, Stop } from 'react-native-svg';
import { Picker } from '@react-native-picker/picker';

const { width } = Dimensions.get('window');
const DEBUG = false;

export default function DistributorDB({ navigation, route }) {
  const distributor = route?.params?.distributor;
  const [shopName, setShopName] = useState('');
  const [unreadCount, setUnreadCount] = useState(0);
  const [dashboardData, setDashboardData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());
  const [selectedMonth, setSelectedMonth] = useState(null); // null = "All Months"
  const [chartView, setChartView] = useState('monthly'); // 'monthly' or 'daily'
  const isMountedRef = useRef(true);
  const drawerAnim = useState(new Animated.Value(0))[0];
  const [drawerAnimating, setDrawerAnimating] = useState(false);
  const drawerWidth = Math.max(260, Math.floor(width * 0.8));
  const [menuVisible, setMenuVisible] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const alertShownRef = useRef(false);
  const lastDistributorIdRef = useRef(null);
  const navigationLockRef = useRef(false);
  const autoRefreshIntervalRef = useRef(null);
  const appStateRef = useRef(AppState.currentState);
  const fetchLockRef = useRef(false);
  const fetchControllerRef = useRef(null);
  const lastFetchTimeRef = useRef(0);

  const showErrorOnce = (title, message) => {
    if (alertShownRef.current) return;
    alertShownRef.current = true;
    Alert.alert(title, message);
    setTimeout(() => { alertShownRef.current = false; }, 5000);
  };

  const fetchJsonWithDiagnostics = async (url, key, timeout = 30000) => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeout);
    
    try {
      const response = await fetch(url, { signal: controller.signal });
      clearTimeout(timeoutId);
  const contentType = response.headers?.get?.('content-type') || '';
  const raw = await response.text();
  try {
    const data = raw ? JSON.parse(raw) : {};
    return { ok: response.ok, status: response.status, contentType, data, raw };
  } catch (e) {
    throw new Error('Invalid JSON from server');
      }
    } catch (error) {
      clearTimeout(timeoutId);
      if (error.name === 'AbortError') {
        throw new Error('Request timeout - server took too long to respond');
      }
      throw error;
  }
};

  const openDrawer = () => {
    if (menuVisible || drawerAnimating) return;
    setDrawerAnimating(true);
    setMenuVisible(true);
    Animated.timing(drawerAnim, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: true })
      .start(() => setDrawerAnimating(false));
  };

  const closeDrawer = () => {
    if (!menuVisible || drawerAnimating) return;
    setDrawerAnimating(true);
    Animated.timing(drawerAnim, { toValue: 0, duration: 200, easing: Easing.in(Easing.cubic), useNativeDriver: true })
      .start(({ finished }) => {
        if (finished) setMenuVisible(false);
        setDrawerAnimating(false);
      });
  };

  const navigateWithGuard = (screen, extraParams = {}) => {
    if (navigationLockRef.current) return;
    navigationLockRef.current = true;

    const performNavigation = () => {
      navigation.navigate(screen, { distributor, ...extraParams });
      setTimeout(() => {
        navigationLockRef.current = false;
      }, 500);
    };

    if (menuVisible) {
      closeDrawer();
      setTimeout(performNavigation, 220);
    } else {
      performNavigation();
    }
  };
  
  useEffect(() => {
    isMountedRef.current = true;
    return () => { 
      isMountedRef.current = false;
      // Cancel any pending requests on unmount
      if (fetchControllerRef.current) {
        fetchControllerRef.current.abort();
        fetchControllerRef.current = null;
      }
      fetchLockRef.current = false;
    };
  }, []);

  useFocusEffect(
    React.useCallback(() => {
      if (!distributor?.distributor_id) {
        setLoading(false);
        Alert.alert('Error', 'Distributor information is missing. Please log in again.', [
          { text: 'OK', onPress: () => navigation.replace('DistributorLoginScreen') }
        ]);
        return;
      }

      const currentDistributorId = distributor.distributor_id;
      const distributorChanged = lastDistributorIdRef.current !== null && 
                              lastDistributorIdRef.current !== currentDistributorId;
      
      if (distributorChanged) {
        setDashboardData(null);
        setShopName('');
        setUnreadCount(0);
      }
      
      lastDistributorIdRef.current = currentDistributorId;

      fetchShopName();
      fetchUnreadCount();
      fetchDashboardData(true); // Show loading on initial fetch

      // Auto-refresh function that updates all data
      const performAutoRefresh = async () => {
        if (!isMountedRef.current || appStateRef.current !== 'active') return;
        if (fetchLockRef.current) return; // Skip if manual refresh is in progress
        
        try {
          // Update all dashboard data silently (no loading indicator)
          await Promise.all([
            fetchShopName(),
            fetchUnreadCount(),
            fetchDashboardData(false)
          ]);
        } catch (error) {
          // Silently handle errors during auto-refresh
          if (DEBUG) console.log('Auto-refresh error:', error);
        }
      };

      // Set up auto-refresh interval (every 15 seconds)
      autoRefreshIntervalRef.current = setInterval(performAutoRefresh, 15000);

      // Handle app state changes (pause updates when app is in background)
      const appStateSubscription = AppState.addEventListener('change', (nextAppState) => {
        if (appStateRef.current.match(/inactive|background/) && nextAppState === 'active') {
          // App has come to the foreground, refresh data immediately
          if (isMountedRef.current) {
            performAutoRefresh();
          }
        }
        appStateRef.current = nextAppState;
      });

      const backHandler = BackHandler.addEventListener('hardwareBackPress', () => {
        Alert.alert(
          'Exit App',
          'Are you sure you want to exit the application?',
          [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Exit', style: 'destructive', onPress: () => BackHandler.exitApp() }
          ],
          { cancelable: true }
        );
        return true;
      });

      return () => {
        if (autoRefreshIntervalRef.current) {
          clearInterval(autoRefreshIntervalRef.current);
          autoRefreshIntervalRef.current = null;
        }
        appStateSubscription?.remove();
        backHandler.remove();
      };
    }, [distributor?.distributor_id])
  );

  const fetchShopName = async () => {
    if (!isMountedRef.current) return;
    try {
      const url = `${API_BASE_URL}/get_shop_name.php?distributor_id=${distributor.distributor_id}`;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);
      
      const response = await fetch(url, { signal: controller.signal });
      clearTimeout(timeoutId);
      
      const contentType = response.headers?.get?.('content-type') || '';
      const raw = await response.text();
      const data = raw ? JSON.parse(raw) : {};
      
      if (!isMountedRef.current) return;
      if (data.success && data.shop_name) {
        setShopName(data.shop_name);
      }
    } catch (error) {
      if (error.name === 'AbortError') return;
      if (DEBUG) console.log('Error fetching shop name:', error);
      if (!isMountedRef.current) return;
      if (!shopName) setShopName('My Shop');
    }
  };

  const fetchUnreadCount = async () => {
    if (!isMountedRef.current) return;
    try {
      const url = `${API_BASE_URL}/get_distributor_notifications.php?distributor_id=${distributor.distributor_id}`;
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 10000);
      
      const response = await fetch(url, { signal: controller.signal });
      clearTimeout(timeoutId);
      
      const contentType = response.headers?.get?.('content-type') || '';
      const raw = await response.text();
      const data = raw ? JSON.parse(raw) : {};
      
      if (!isMountedRef.current) return;
      if (data.success && Array.isArray(data.notifications)) {
        const unread = data.notifications.filter(n => n.status === 'Unread').length;
        setUnreadCount(unread);
      }
    } catch (error) {
      if (error.name === 'AbortError') return;
      if (DEBUG) console.log('Error fetching unread count:', error);
    }
  };

  const fetchDashboardData = async (showLoading = true) => {
    // Prevent rapid successive calls (debounce: minimum 500ms between calls)
    const now = Date.now();
    if (fetchLockRef.current || (now - lastFetchTimeRef.current < 500)) {
      return;
    }
    
    if (!distributor?.distributor_id) {
      console.error('Cannot fetch dashboard data: distributor_id is missing');
      if (!isMountedRef.current) return;
      setLoading(false);
      return;
    }
    
    fetchLockRef.current = true;
    lastFetchTimeRef.current = now;
    
    // Cancel previous request if still pending
    if (fetchControllerRef.current) {
      fetchControllerRef.current.abort();
    }
    
    const controller = new AbortController();
    fetchControllerRef.current = controller;
    
    try {
      if (showLoading && isMountedRef.current) {
        setLoading(true);
      }
      const url = `${API_BASE_URL}/get_dashboard_data.php?distributor_id=${distributor.distributor_id}&t=${Date.now()}`;
      
      const timeoutId = setTimeout(() => controller.abort(), 30000);
      const response = await fetch(url, { signal: controller.signal });
      clearTimeout(timeoutId);
      
      if (controller.signal.aborted) return;
      
      const contentType = response.headers?.get?.('content-type') || '';
      const raw = await response.text();
      const data = raw ? JSON.parse(raw) : {};
      
      if (!isMountedRef.current) return;
      
      if (data.success) {
        // Always update dashboard data to ensure latest values are shown
        setDashboardData(data.dashboard);
        if (data.dashboard?.available_years?.length > 0 && !selectedYear) {
          setSelectedYear(Math.max(...data.dashboard.available_years));
        }
      } else {
        if (showLoading && isMountedRef.current) {
          showErrorOnce('Error', data.error || 'Failed to fetch dashboard data');
        }
      }
    } catch (error) {
      if (error.name === 'AbortError') {
        // Request was cancelled, ignore
        return;
      }
      console.error('Error fetching dashboard data:', error);
      if (showLoading && isMountedRef.current) {
        showErrorOnce('Error', 'Network error. Please try again.');
      }
    } finally {
      fetchLockRef.current = false;
      fetchControllerRef.current = null;
      if (isMountedRef.current) {
      setLoading(false);
      }
    }
  };

  const onRefresh = async () => {
    if (fetchLockRef.current || refreshing) return;
    if (!isMountedRef.current) return;
    
    setRefreshing(true);
    try {
    await Promise.all([
      fetchShopName(),
      fetchUnreadCount(),
        fetchDashboardData(false) // Don't show loading spinner on pull-to-refresh
    ]);
    } catch (error) {
      if (DEBUG) console.log('Refresh error:', error);
    } finally {
      if (isMountedRef.current) {
    setRefreshing(false);
      }
    }
  };

  const formatCurrency = (amount) => {
    return `₱${Number(amount || 0).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const formatNumber = (num) => {
    return Number(num || 0).toLocaleString('en-PH');
  };

  // Render Today's Overview Cards
  const renderTodaysOverview = () => {
    const overview = dashboardData?.todays_overview || {};
    return (
      <View style={styles.overviewGrid}>
        <TouchableOpacity 
          activeOpacity={0.9} 
          style={styles.statCardWrapper}
          disabled={loading || refreshing}
        >
          <LinearGradient colors={['#E3F2FD', '#FFFFFF']} style={styles.statCard}>
            <View style={[styles.statIconContainer, { backgroundColor: '#3578C9' }]}>
              <Ionicons name="receipt" size={28} color="#FFFFFF" />
            </View>
            <Text style={styles.statValue}>{formatNumber(overview.todays_orders || 0)}</Text>
            <Text style={styles.statLabel}>Today's Orders</Text>
            <View style={styles.statDivider} />
          </LinearGradient>
        </TouchableOpacity>
        <TouchableOpacity 
          activeOpacity={0.9} 
          style={styles.statCardWrapper}
          disabled={loading || refreshing}
        >
          <LinearGradient colors={['#E8F5E9', '#FFFFFF']} style={styles.statCard}>
            <View style={[styles.statIconContainer, { backgroundColor: '#4CAF50' }]}>
              <Ionicons name="cash" size={28} color="#FFFFFF" />
            </View>
            <Text style={styles.statValue}>{formatCurrency(overview.todays_revenue || 0)}</Text>
            <Text style={styles.statLabel}>Today's Revenue</Text>
            <View style={styles.statDivider} />
          </LinearGradient>
        </TouchableOpacity>
        <TouchableOpacity 
          activeOpacity={0.9} 
          style={styles.statCardWrapper}
          disabled={loading || refreshing}
        >
          <LinearGradient colors={['#FFF3E0', '#FFFFFF']} style={styles.statCard}>
            <View style={[styles.statIconContainer, { backgroundColor: '#FF9800' }]}>
              <Ionicons name="time" size={28} color="#FFFFFF" />
            </View>
            <Text style={styles.statValue}>{formatNumber(overview.pending_orders || 0)}</Text>
            <Text style={styles.statLabel}>Pending Orders</Text>
            <View style={styles.statDivider} />
          </LinearGradient>
        </TouchableOpacity>
        <TouchableOpacity 
          activeOpacity={0.9} 
          style={styles.statCardWrapper}
          disabled={loading || refreshing}
        >
          <LinearGradient colors={['#E8F5E9', '#FFFFFF']} style={styles.statCard}>
            <View style={[styles.statIconContainer, { backgroundColor: '#4CAF50' }]}>
              <Ionicons name="checkmark-circle" size={28} color="#FFFFFF" />
            </View>
            <Text style={styles.statValue}>{formatNumber(overview.completed_today || 0)}</Text>
            <Text style={styles.statLabel}>Completed Today</Text>
            <View style={styles.statDivider} />
          </LinearGradient>
        </TouchableOpacity>
      </View>
    );
  };

  // Render Business Health Cards
  const renderBusinessHealth = () => {
    const health = dashboardData?.business_health || {};
    return (
      <View style={styles.healthGrid}>
        <TouchableOpacity 
          activeOpacity={0.9} 
          style={styles.healthCardWrapper}
          disabled={loading || refreshing}
        >
          <LinearGradient colors={['#3FE0E8', '#3578C9']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.healthCard}>
            <View style={styles.healthIconContainer}>
              <Ionicons name="calendar" size={32} color="#FFFFFF" />
            </View>
            <Text style={styles.healthValue}>{formatCurrency(health.monthly_revenue || 0)}</Text>
            <Text style={styles.healthLabel}>Monthly Revenue</Text>
            <View style={styles.healthTrend}>
              <Ionicons name="trending-up" size={16} color="#FFFFFF" />
              <Text style={styles.healthTrendText}>This Month</Text>
            </View>
      </LinearGradient>
    </TouchableOpacity>
        <TouchableOpacity 
          activeOpacity={0.9} 
          style={styles.healthCardWrapper}
          disabled={loading || refreshing}
        >
          <LinearGradient colors={['#3578C9', '#3FE0E8']} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.healthCard}>
            <View style={styles.healthIconContainer}>
              <Ionicons name="calendar-number" size={32} color="#FFFFFF" />
            </View>
            <Text style={styles.healthValue}>{formatCurrency(health.weekly_revenue || 0)}</Text>
            <Text style={styles.healthLabel}>This Week's Revenue</Text>
            <View style={styles.healthTrend}>
              <Ionicons name="trending-up" size={16} color="#FFFFFF" />
              <Text style={styles.healthTrendText}>This Week</Text>
            </View>
          </LinearGradient>
        </TouchableOpacity>
      </View>
    );
  };

  // Render Doughnut Chart for Order Status Breakdown
  const renderDoughnutChart = () => {
    const breakdown = dashboardData?.order_status_breakdown || {};
    const data = breakdown.data || {};
    const total = breakdown.total || 0;

    if (total === 0) {
      return (
        <View style={styles.chartCard}>
          <View style={styles.chartHeader}>
            <View>
              <Text style={styles.chartTitle}>Order Status Breakdown</Text>
              <Text style={styles.chartSubtitle}>Distribution of all orders</Text>
            </View>
          </View>
          <View style={styles.emptyStateContainer}>
            <Ionicons name="pie-chart-outline" size={64} color="#E0E0E0" />
            <Text style={styles.emptyChartText}>No orders yet</Text>
            <Text style={styles.emptyChartSubtext}>Orders will appear here once they're created</Text>
          </View>
        </View>
      );
    }

    const statusColors = {
      'Pending': { main: '#FFC107', light: '#FFF9C4', dark: '#FFA000' },
      'Processing': { main: '#2196F3', light: '#BBDEFB', dark: '#1976D2' },
      'Out for Delivery': { main: '#9C27B0', light: '#E1BEE7', dark: '#7B1FA2' },
      'Completed': { main: '#4CAF50', light: '#C8E6C9', dark: '#388E3C' },
      'Cancelled': { main: '#F44336', light: '#FFCDD2', dark: '#D32F2F' }
    };

    const statusArray = Object.entries(data)
      .map(([status, info]) => {
        const colorScheme = statusColors[status] || { main: '#999', light: '#E0E0E0', dark: '#757575' };
        return {
        status,
          count: info.count,
          percentage: info.percentage,
          color: String(colorScheme.main),
          lightColor: String(colorScheme.light),
          darkColor: String(colorScheme.dark)
        };
      })
      .sort((a, b) => b.count - a.count);

    // Calculate angles for doughnut chart with improved design (smaller size)
    const centerX = 80;
    const centerY = 80;
    const radius = 55;
    const innerRadius = 32;
    const gap = 2; // Gap between segments
    let currentAngle = -90; // Start at top

    const paths = [];
    statusArray.forEach((item, index) => {
      const angle = (item.percentage / 100) * 360;
      const adjustedAngle = angle - (gap * (360 / (statusArray.length * 360))); // Adjust for gaps
      const startAngle = currentAngle + (gap / 2);
      const endAngle = currentAngle + adjustedAngle;

      const startAngleRad = (startAngle * Math.PI) / 180;
      const endAngleRad = (endAngle * Math.PI) / 180;

      const x1 = centerX + radius * Math.cos(startAngleRad);
      const y1 = centerY + radius * Math.sin(startAngleRad);
      const x2 = centerX + radius * Math.cos(endAngleRad);
      const y2 = centerY + radius * Math.sin(endAngleRad);

      const x3 = centerX + innerRadius * Math.cos(endAngleRad);
      const y3 = centerY + innerRadius * Math.sin(endAngleRad);
      const x4 = centerX + innerRadius * Math.cos(startAngleRad);
      const y4 = centerY + innerRadius * Math.sin(startAngleRad);

      const largeArc = adjustedAngle > 180 ? 1 : 0;

      const path = `M ${x1} ${y1} A ${radius} ${radius} 0 ${largeArc} 1 ${x2} ${y2} L ${x3} ${y3} A ${innerRadius} ${innerRadius} 0 ${largeArc} 0 ${x4} ${y4} Z`;

      paths.push({ 
        path, 
        color: String(item.color), 
        lightColor: String(item.lightColor),
        darkColor: String(item.darkColor),
        status: item.status, 
        count: item.count, 
        percentage: item.percentage,
        midAngle: currentAngle + (adjustedAngle / 2)
      });
      currentAngle = endAngle + gap;
    });
    
    return (
      <View style={styles.chartCard}>
        <View style={styles.chartHeader}>
          <View>
            <Text style={styles.chartTitle}>Order Status Breakdown</Text>
            <Text style={styles.chartSubtitle}>Distribution of all orders</Text>
        </View>
          <View style={styles.chartTotalBadge}>
            <Text style={styles.chartTotalText}>{total}</Text>
            <Text style={styles.chartTotalLabel}>Total</Text>
          </View>
        </View>
        <View style={styles.chartContent}>
          <View style={styles.doughnutContainer}>
            <View style={styles.doughnutWrapper}>
              <Svg width={160} height={160} viewBox="0 0 160 160">
                <Defs>
                  <SvgLinearGradient id="segmentGradient" x1="0%" y1="0%" x2="100%" y2="100%">
                    <Stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.4" />
                    <Stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
                  </SvgLinearGradient>
                  <SvgRadialGradient id="innerGradient" cx="50%" cy="50%">
                    <Stop offset="0%" stopColor="#E3F2FD" stopOpacity="0.8" />
                    <Stop offset="100%" stopColor="#FFFFFF" stopOpacity="1" />
                  </SvgRadialGradient>
                </Defs>
                
                {/* Outer glow effect */}
                <Circle cx={centerX} cy={centerY} r={radius + 5} fill="none" stroke="rgba(53, 120, 201, 0.1)" strokeWidth={10} />
                
                {paths.map((segment, index) => (
                  <G key={index}>
                    {/* Shadow/glow effect */}
                    <Path
                      d={segment.path}
                      fill={segment.darkColor}
                      opacity={0.25}
                      transform={`translate(2, 2)`}
                    />
                    {/* Main segment */}
                    <Path
                      d={segment.path}
                      fill={segment.color}
                      stroke="#FFFFFF"
                      strokeWidth={4}
                      opacity={0.95}
                    />
                    {/* Highlight effect */}
                    <Path
                      d={segment.path}
                      fill="url(#segmentGradient)"
                      opacity={0.3}
                    />
                  </G>
                ))}
                
                {/* Inner circle with gradient */}
                <Circle cx={centerX} cy={centerY} r={innerRadius - 2} fill="#FFFFFF" />
                <Circle cx={centerX} cy={centerY} r={innerRadius - 2} fill="url(#innerGradient)" />
                
                {/* Center text with shadow */}
                <SvgText
                  x={centerX}
                  y={centerY - 6}
                  fontSize="20"
                  fontWeight="bold"
                  fill="#3578C9"
                  textAnchor="middle"
                  opacity={0.9}
                >
                  {total}
                </SvgText>
                <SvgText
                  x={centerX}
                  y={centerY + 6}
                  fontSize="11"
                  fill="#888"
                  textAnchor="middle"
                  fontWeight="600"
                >
                  Total
                </SvgText>
              </Svg>
          </View>
        </View>
          <View style={styles.legendContainer}>
            {statusArray.map((item, index) => (
              <TouchableOpacity key={index} activeOpacity={0.8} style={styles.legendItem}>
                <View style={styles.legendColorWrapper}>
                  <View style={[styles.legendColor, { backgroundColor: item.color }]}>
                    <View style={[styles.legendColorInner, { backgroundColor: item.lightColor }]} />
              </View>
                  <View style={[styles.legendColorRing, { borderColor: item.color }]} />
              </View>
                <View style={styles.legendText}>
                  <Text style={styles.legendLabel}>{item.status}</Text>
                  <View style={styles.legendStats}>
                    <View style={[styles.legendCountBadge, { backgroundColor: item.lightColor }]}>
                      <Text style={[styles.legendCount, { color: item.darkColor }]}>{item.count}</Text>
            </View>
                    <Text style={[styles.legendPercentage, { color: item.darkColor }]}>({item.percentage}%)</Text>
                  </View>
                </View>
              </TouchableOpacity>
          ))}
        </View>
        </View>
      </View>
    );
  };

  // Render Line Chart for Sales Trend
  const renderLineChart = () => {
    const trend = dashboardData?.sales_trend || {};
    const monthlyData = trend.monthly || [];
    const dailyData = trend.daily || [];
    const availableYears = dashboardData?.available_years || [];

    // Filter data based on selected year and month
    let chartData = [];
    let isDailyView = false; // Track if we're showing daily data
    
    if (chartView === 'monthly') {
      // If a specific month is selected, show daily data for that month
      if (selectedMonth !== null) {
        isDailyView = true;
        if (Array.isArray(dailyData)) {
          chartData = dailyData.filter(item => {
            if (!item || !item.date) return false;
            try {
              const date = new Date(item.date);
              // Check if date is valid and matches selected year and month
              if (isNaN(date.getTime())) return false;
              const itemYear = date.getFullYear();
              const itemMonth = date.getMonth() + 1; // getMonth() returns 0-11
              return itemYear == selectedYear && itemMonth == selectedMonth;
            } catch (e) {
              return false;
            }
          });
        }
      } else {
        // Show all months for the selected year
        if (Array.isArray(monthlyData)) {
          chartData = monthlyData.filter(item => {
            if (!item) return false;
            const itemYear = item.year || parseInt(item.month?.split('-')[0] || '0');
            return itemYear == selectedYear;
        });
      }
      }
    } else {
      // Daily view mode
      isDailyView = true;
      if (Array.isArray(dailyData)) {
        if (selectedMonth) {
          chartData = dailyData.filter(item => {
            if (!item || !item.date) return false;
            try {
              const date = new Date(item.date);
              if (isNaN(date.getTime())) return false;
              return date.getFullYear() == selectedYear && (date.getMonth() + 1) == selectedMonth;
            } catch (e) {
              return false;
            }
          });
    } else {
          chartData = dailyData.filter(item => {
            if (!item || !item.date) return false;
            try {
              const date = new Date(item.date);
              if (isNaN(date.getTime())) return false;
              return date.getFullYear() == selectedYear;
            } catch (e) {
              return false;
            }
          });
        }
      }
    }

    // Ensure chartData is always an array
    if (!Array.isArray(chartData)) {
      chartData = [];
    }

    // Process data based on view type FIRST (before checking if empty)
    // This ensures daily view shows all days even if chartData is empty
    let processedData = chartData || [];
    
    if (isDailyView) {
      // When showing daily data for a specific month, ensure all days are shown
      // Safety check: selectedMonth must not be null for daily view
      if (selectedMonth === null || selectedMonth < 1 || selectedMonth > 12) {
        // If no month selected, use current month as fallback
        processedData = chartData || [];
      } else {
        try {
      // Get number of days in the selected month
      const daysInMonth = new Date(selectedYear, selectedMonth, 0).getDate();
      const dailyMap = new Map();
      
      // Map existing daily data by day number
      if (Array.isArray(chartData)) {
        chartData.forEach(item => {
          if (item && item.date) {
            try {
              const date = new Date(item.date);
              // Verify the date is valid and matches the selected month
              if (!isNaN(date.getTime()) && date.getFullYear() == selectedYear && (date.getMonth() + 1) == selectedMonth) {
                const day = date.getDate();
                dailyMap.set(day, item);
              }
            } catch (e) {
              // Skip invalid dates
                  if (DEBUG) console.error('Invalid date in chartData:', item.date);
            }
          }
        });
      }
      
      // Create array with all days of the month
      processedData = [];
      for (let day = 1; day <= daysInMonth; day++) {
        if (dailyMap.has(day)) {
          const item = dailyMap.get(day);
          processedData.push({
            ...item,
            date: item.date || `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
            day: day,
            revenue: parseFloat(item.revenue || 0)
          });
        } else {
          // Add empty day with 0 revenue
          processedData.push({
            date: `${selectedYear}-${String(selectedMonth).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
            day: day,
            revenue: 0,
            orders: 0
          });
            }
          }
        } catch (error) {
          console.error('Error processing daily data:', error);
          processedData = chartData || [];
      }
      }
    } else if (chartView === 'monthly') {
      if (selectedMonth === null) {
        // Show all 12 months for the selected year
        // Create array for all 12 months
        const monthMap = new Map();
        chartData.forEach(item => {
          let monthNum = 0;
          if (item.month_num) {
            monthNum = parseInt(item.month_num);
          } else if (item.month) {
            // Handle both 'YYYY-MM' and 'YYYY-M' formats
            const parts = item.month.split('-');
            if (parts.length >= 2) {
              monthNum = parseInt(parts[1]);
      }
          }
          if (monthNum > 0 && monthNum <= 12) {
            monthMap.set(monthNum, item);
          }
        });
        
        processedData = [];
        for (let m = 1; m <= 12; m++) {
          if (monthMap.has(m)) {
            const item = monthMap.get(m);
            processedData.push({
              ...item,
              month: item.month || `${selectedYear}-${String(m).padStart(2, '0')}`,
              month_num: m
            });
          } else {
            // Add empty month
            processedData.push({ 
              month: `${selectedYear}-${String(m).padStart(2, '0')}`, 
              month_num: m,
              revenue: 0, 
              orders: 0 
            });
        }
      }
      } else {
        // Show only the selected month - use the filtered monthly data
        if (Array.isArray(chartData) && chartData.length > 0) {
          processedData = chartData;
        } else {
          // Create single month entry with zero revenue
          processedData = [{
            month: `${selectedYear}-${String(selectedMonth).padStart(2, '0')}`,
            month_num: selectedMonth,
            revenue: 0,
            orders: 0
          }];
    }
      }
    } else {
      // For daily view, processedData is already set to chartData
      processedData = chartData || [];
    }
    
    // Ensure processedData is always an array
    if (!Array.isArray(processedData)) {
      processedData = [];
    }
    
    // Check if we should show empty state
    // Don't show empty if we're in daily view (we'll show all days with 0 revenue)
    // Only show empty if processedData is truly empty after processing
    const shouldShowEmpty = processedData.length === 0 && !isDailyView;
    
    if (shouldShowEmpty) {
    return (
      <View style={styles.chartCard}>
        <View style={styles.chartHeader}>
            <View style={styles.chartTitleRow}>
              <Ionicons name="trending-up" size={20} color="#3578C9" style={styles.chartTitleIcon} />
              <Text style={styles.chartTitle}>
                {chartView === 'monthly' ? 'Monthly Sales Trend' : 'Daily Sales Trend'}
              </Text>
          </View>
            <View style={styles.chartFiltersRow}>
              <View style={styles.filterContainer}>
                <Text style={styles.filterLabelInline}>Year:</Text>
                <View style={styles.pickerContainerInline}>
                  <Picker
                    selectedValue={selectedYear}
                    onValueChange={(value) => {
                      if (!isMountedRef.current) return;
                      try {
                        const newYear = parseInt(value);
                        if (!isNaN(newYear) && newYear > 0) {
                          setSelectedYear(newYear);
                      if (chartView === 'daily' && selectedMonth) {
                        setSelectedMonth(null);
                          }
                        }
                      } catch (error) {
                        console.error('Error updating selected year:', error);
                      }
                    }}
                    style={styles.pickerInline}
                    dropdownIconColor="#3578C9"
                  >
                    {availableYears.length > 0 ? (
                      availableYears.map(year => (
                        <Picker.Item key={year} label={String(year)} value={year} />
                      ))
                    ) : (
                      <Picker.Item label={String(selectedYear)} value={selectedYear} />
                    )}
                  </Picker>
        </View>
          </View>
              {chartView === 'monthly' && (
                <View style={styles.filterContainer}>
                  <Text style={styles.filterLabelInline}>Month:</Text>
                  <View style={styles.pickerContainerInline}>
                    <Picker
                      selectedValue={selectedMonth}
                      onValueChange={(value) => {
                        if (!isMountedRef.current) return;
                        try {
                          setSelectedMonth(value);
                        } catch (error) {
                          console.error('Error updating selected month:', error);
                        }
                      }}
                      style={styles.pickerInline}
                      dropdownIconColor="#3578C9"
                    >
                      <Picker.Item label="All Months" value={null} />
                      {[1,2,3,4,5,6,7,8,9,10,11,12].map(month => {
                        try {
                          const monthName = new Date(selectedYear || new Date().getFullYear(), month-1).toLocaleString('default', { month: 'long' });
                          return <Picker.Item key={month} label={monthName} value={month} />;
                        } catch (e) {
                          return <Picker.Item key={month} label={`Month ${month}`} value={month} />;
                        }
                      })}
                    </Picker>
          </View>
          </View>
              )}
              {chartView === 'daily' && (
                <View style={styles.filterContainer}>
                  <Text style={styles.filterLabelInline}>Month:</Text>
                  <View style={styles.pickerContainerInline}>
                    <Picker
                      selectedValue={selectedMonth}
                      onValueChange={(value) => setSelectedMonth(value)}
                      style={styles.pickerInline}
                      dropdownIconColor="#3578C9"
                    >
                      <Picker.Item label="All Months" value={null} />
                      {[1,2,3,4,5,6,7,8,9,10,11,12].map(month => (
                        <Picker.Item key={month} label={new Date(selectedYear, month-1).toLocaleString('default', { month: 'long' })} value={month} />
                      ))}
                    </Picker>
        </View>
        </View>
              )}
              <TouchableOpacity 
                style={styles.filterButton}
                onPress={() => {
                  // Force chart to recalculate by toggling a dummy state
                  // The chart will automatically update when selectedYear/selectedMonth change
                  // This button is mainly for visual feedback
                }}
              >
                <Ionicons name="filter" size={16} color="#FFFFFF" />
                <Text style={styles.filterButtonText}>Filter</Text>
              </TouchableOpacity>
                    </View>
                    </View>
          <View style={styles.emptyStateContainer}>
            <Ionicons name="trending-up-outline" size={64} color="#E0E0E0" />
            <Text style={styles.emptyChartText}>No data available</Text>
            <Text style={styles.emptyChartSubtext}>Sales data will appear here once orders are placed</Text>
        </View>
      </View>
    );
    }
    
    // Now calculate chart dimensions and spacing after processedData is ready
    const maxRevenue = Math.max(...(processedData.length > 0 ? processedData.map(d => parseFloat(d.revenue || 0)) : [0]), 1);
    const chartHeight = 280;
    const chartWidth = width - 80;
    const paddingLeft = 60; // More space for Y-axis labels
    const paddingRight = 20;
    const paddingTop = 40;
    const paddingBottom = 50; // Space for X-axis labels
    const graphHeight = chartHeight - paddingTop - paddingBottom;
    const graphWidth = chartWidth - paddingLeft - paddingRight;
    // Calculate point spacing based on processed data length
    let pointSpacing;
    if (isDailyView) {
      // For daily view, space points evenly across all days
      pointSpacing = graphWidth / Math.max(processedData.length - 1, 1);
    } else if (chartView === 'monthly' && selectedMonth === null && processedData.length === 12) {
      pointSpacing = graphWidth / 11; // For 12 months, 11 intervals
    } else {
      pointSpacing = graphWidth / Math.max(processedData.length - 1, 1);
    }
    
    // Build path for line and area
    let pathData = '';
    let areaPathData = '';
    const points = [];
    
    // Always process data if we have processedData (even if all values are 0)
    if (Array.isArray(processedData) && processedData.length > 0) {
      processedData.forEach((item, index) => {
        if (!item) return;
        const x = paddingLeft + (index * pointSpacing);
        const revenue = parseFloat(item.revenue || 0);
        // Calculate y position (even if revenue is 0, it will be at the bottom)
        const y = paddingTop + graphHeight - (revenue / maxRevenue) * graphHeight;
        
        // Determine label based on view type
        let label = '';
        if (isDailyView) {
          // For daily view, show day number
          label = String(item.day || index + 1);
        } else if (chartView === 'monthly') {
          // For monthly view, show month abbreviation
          label = item.month ? new Date(item.month + '-01').toLocaleString('default', { month: 'short' }) : '';
        } else {
          // For daily view (non-monthly), show day and month
          label = item.date ? new Date(item.date).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' }) : '';
        }
        
        points.push({ x, y, revenue, item, label });
        
        if (index === 0) {
          pathData += `M ${x} ${y}`;
          areaPathData += `M ${x} ${paddingTop + graphHeight} L ${x} ${y}`;
        } else {
          pathData += ` L ${x} ${y}`;
          areaPathData += ` L ${x} ${y}`;
        }
      });
      
      // Close area path
      if (points.length > 0) {
        const lastPoint = points[points.length - 1];
        areaPathData += ` L ${lastPoint.x} ${paddingTop + graphHeight} Z`;
      }
    } else {
      // If no processedData, create a minimal path to prevent errors
      pathData = '';
      areaPathData = '';
    }

    // Format Y-axis values
    const formatYAxisValue = (value) => {
      if (value >= 1000000) {
        return `₱${(value / 1000000).toFixed(1)}M`;
      } else if (value >= 1000) {
        return `₱${(value / 1000).toFixed(1)}K`;
      } else {
        return `₱${value.toFixed(0)}`;
      }
    };

    return (
      <View style={styles.chartCard}>
        <View style={styles.chartHeader}>
          <View style={styles.chartTitleRow}>
            <Ionicons name="trending-up" size={20} color="#3578C9" style={styles.chartTitleIcon} />
            <Text style={styles.chartTitle}>
              {chartView === 'monthly' ? 'Monthly Sales Trend' : 'Daily Sales Trend'}
              </Text>
            </View>
          <View style={styles.chartFiltersRow}>
            <View style={styles.filterContainer}>
              <Text style={styles.filterLabelInline}>Year:</Text>
              <View style={styles.pickerContainerInline}>
                <Picker
                  selectedValue={selectedYear}
                  onValueChange={(value) => {
                    if (!isMountedRef.current) return;
                    try {
                    const newYear = parseInt(value);
                      if (!isNaN(newYear) && newYear > 0) {
                    setSelectedYear(newYear);
                    if (chartView === 'daily' && selectedMonth) {
                      setSelectedMonth(null);
                        }
                      }
                    } catch (error) {
                      console.error('Error updating selected year:', error);
                    }
                  }}
                  style={styles.pickerInline}
                  dropdownIconColor="#3578C9"
                >
                  {availableYears.length > 0 ? (
                    availableYears.map(year => (
                      <Picker.Item key={year} label={String(year)} value={year} />
                    ))
                  ) : (
                    <Picker.Item label={String(selectedYear)} value={selectedYear} />
                  )}
                </Picker>
              </View>
            </View>
            {chartView === 'monthly' && (
              <View style={styles.filterContainer}>
                <Text style={styles.filterLabelInline}>Month:</Text>
                <View style={styles.pickerContainerInline}>
                  <Picker
                    selectedValue={selectedMonth}
                    onValueChange={(value) => {
                      if (!isMountedRef.current) return;
                      try {
                      setSelectedMonth(value);
                      } catch (error) {
                        console.error('Error updating selected month:', error);
                      }
                    }}
                    style={styles.pickerInline}
                  >
                    <Picker.Item label="All Months" value={null} />
                    {[1,2,3,4,5,6,7,8,9,10,11,12].map(month => {
                      try {
                        const monthName = new Date(selectedYear || new Date().getFullYear(), month-1).toLocaleString('default', { month: 'long' });
                        return <Picker.Item key={month} label={monthName} value={month} />;
                      } catch (e) {
                        return <Picker.Item key={month} label={`Month ${month}`} value={month} />;
                      }
                    })}
                  </Picker>
                </View>
              </View>
            )}
            {chartView === 'daily' && (
              <View style={styles.filterContainer}>
                <Text style={styles.filterLabelInline}>Month:</Text>
                <View style={styles.pickerContainerInline}>
                  <Picker
                    selectedValue={selectedMonth}
                    onValueChange={(value) => {
                      if (!isMountedRef.current) return;
                      try {
                      setSelectedMonth(value);
                      } catch (error) {
                        console.error('Error updating selected month:', error);
                      }
                    }}
                    style={styles.pickerInline}
                  >
                    <Picker.Item label="All Months" value={null} />
                    {[1,2,3,4,5,6,7,8,9,10,11,12].map(month => {
                      try {
                        const monthName = new Date(selectedYear || new Date().getFullYear(), month-1).toLocaleString('default', { month: 'long' });
                        return <Picker.Item key={month} label={monthName} value={month} />;
                      } catch (e) {
                        return <Picker.Item key={month} label={`Month ${month}`} value={month} />;
                      }
                    })}
                  </Picker>
                </View>
              </View>
            )}
            <TouchableOpacity 
              style={styles.filterButton}
              onPress={() => {
                // Force chart to recalculate by toggling a dummy state
                // The chart will automatically update when selectedYear/selectedMonth change
                // This button is mainly for visual feedback
              }}
            >
              <Ionicons name="filter" size={16} color="#FFFFFF" />
              <Text style={styles.filterButtonText}>Filter</Text>
            </TouchableOpacity>
          </View>
        </View>
        
        {/* Legend */}
        <View style={styles.chartLegend}>
          <View style={styles.legendItemInline}>
            <View style={styles.legendLineIndicator} />
            <View style={styles.legendAreaIndicator} />
            <Text style={styles.legendTextInline}>
              {isDailyView ? 'Daily Sales' : 'Monthly Revenue'}
            </Text>
          </View>
          {(selectedYear || selectedMonth !== null) && (
            <View style={styles.filterIndicator}>
              <Text style={styles.filterIndicatorText}>
                {selectedYear}
                {selectedMonth !== null && selectedMonth >= 1 && selectedMonth <= 12 && (() => {
                  try {
                    return ` - ${new Date(selectedYear, selectedMonth - 1).toLocaleString('default', { month: 'long' })}`;
                  } catch (e) {
                    return ` - Month ${selectedMonth}`;
                  }
                })()}
              </Text>
            </View>
          )}
        </View>
        <View style={styles.lineChartContainer} key={`chart-${selectedYear}-${selectedMonth}-${chartView}`}>
          <Svg width={chartWidth} height={chartHeight}>
            <Defs>
              <SvgLinearGradient id="areaGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                <Stop offset="0%" stopColor="#3578C9" stopOpacity="0.25" />
                <Stop offset="100%" stopColor="#3FE0E8" stopOpacity="0.05" />
              </SvgLinearGradient>
            </Defs>
            
            {/* Background grid lines */}
            {[0, 0.2, 0.4, 0.6, 0.8, 1].map((ratio, i) => {
              const y = paddingTop + graphHeight * (1 - ratio);
              return (
                <Path
                  key={`grid-${i}`}
                  d={`M ${paddingLeft} ${y} L ${paddingLeft + graphWidth} ${y}`}
                  stroke="#E0E0E0"
                  strokeWidth={1}
                  strokeDasharray="2,2"
                />
  );
            })}
            
            {/* Y-axis labels */}
            {[0, 0.2, 0.4, 0.6, 0.8, 1].map((ratio, i) => {
              const y = paddingTop + graphHeight * (1 - ratio);
              const value = maxRevenue * ratio;
              return (
                <SvgText
                  key={`label-${i}`}
                  x={paddingLeft - 8}
                  y={y + 4}
                  fontSize="11"
                  fill="#666"
                  textAnchor="end"
                  fontWeight="500"
                >
                  {formatYAxisValue(value)}
                </SvgText>
              );
            })}
            
            {/* Area fill - render if path exists */}
            {areaPathData && areaPathData.trim().length > 0 && (
              <Path
                d={areaPathData}
                fill="url(#areaGradient)"
              />
            )}
            
            {/* Main line - render if path exists */}
            {pathData && pathData.trim().length > 0 && (
              <Path
                d={pathData}
                fill="none"
                stroke="#3578C9"
                strokeWidth={3}
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            
            {/* Data points - show all points even if revenue is 0 */}
            {points.length > 0 && points.map((point, index) => (
              <Circle
                key={`point-${index}`}
                cx={point.x}
                cy={point.y}
                r={4}
                fill="#3578C9"
                stroke="#FFFFFF"
                strokeWidth={2}
              />
            ))}
            
            {/* X-axis line */}
            <Path
              d={`M ${paddingLeft} ${paddingTop + graphHeight} L ${paddingLeft + graphWidth} ${paddingTop + graphHeight}`}
              stroke="#E0E0E0"
              strokeWidth={2}
            />
            
            {/* X-axis labels (months/days) */}
            {points.map((point, index) => {
              // For daily view, show odd-numbered days to avoid crowding (1, 3, 5, 7, etc.)
              // For monthly view, show all months
              let shouldShowLabel = true;
              let labelText = point.label;
              
              if (isDailyView) {
                const day = point.item?.day || index + 1;
                // Show odd days (1, 3, 5, 7, 9, etc.) or if it's the last day
                shouldShowLabel = (day % 2 === 1) || (day === processedData.length);
                labelText = String(day);
              }
              
              if (!shouldShowLabel) return null;
    
    return (
                <SvgText
                  key={`xlabel-${index}`}
                  x={point.x}
                  y={paddingTop + graphHeight + 20}
                  fontSize="11"
                  fill="#666"
                  textAnchor="middle"
                  fontWeight="500"
                >
                  {labelText}
                </SvgText>
              );
            })}
          </Svg>
            </View>
        <View style={styles.chartDataList}>
          {processedData.map((item, index) => {
            const revenue = parseFloat(item.revenue || 0);
            const percentage = maxRevenue > 0 ? (revenue / maxRevenue) * 100 : 0;
            
            // Format date safely
            let dateLabel = 'Invalid Date';
            try {
              if (isDailyView) {
                // For daily view, show day and month
                if (item.date) {
                  const date = new Date(item.date);
                  if (!isNaN(date.getTime())) {
                    dateLabel = date.toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });
                  } else if (item.day && selectedMonth !== null && selectedMonth >= 1 && selectedMonth <= 12) {
                    // Fallback: use day number if date parsing fails
                    try {
                    const monthName = new Date(selectedYear, selectedMonth - 1).toLocaleString('default', { month: 'short' });
                    dateLabel = `${monthName} ${item.day}`;
                    } catch (e) {
                      dateLabel = `Month ${selectedMonth} Day ${item.day}`;
                  }
                  }
                } else if (item.day && selectedMonth !== null && selectedMonth >= 1 && selectedMonth <= 12) {
                  // Fallback: construct date label from day number
                  try {
                  const monthName = new Date(selectedYear, selectedMonth - 1).toLocaleString('default', { month: 'short' });
                  dateLabel = `${monthName} ${item.day}`;
                  } catch (e) {
                    dateLabel = `Month ${selectedMonth} Day ${item.day}`;
                  }
                }
              } else if (chartView === 'monthly') {
                // For monthly view, show month and year
                if (item.month) {
                  const date = new Date(item.month + '-01');
                  if (!isNaN(date.getTime())) {
                    dateLabel = date.toLocaleString('default', { month: 'short', year: 'numeric' });
                  } else {
                    // Fallback: parse month string manually
                    const parts = item.month.split('-');
                    if (parts.length >= 2) {
                      const year = parts[0];
                      const monthNum = parseInt(parts[1]);
                      const monthName = new Date(parseInt(year), monthNum - 1).toLocaleString('default', { month: 'short' });
                      dateLabel = `${monthName} ${year}`;
                    }
                  }
                } else if (item.month_num) {
                  // Fallback: use month_num if month string is missing
                  const monthName = new Date(selectedYear, item.month_num - 1).toLocaleString('default', { month: 'short' });
                  dateLabel = `${monthName} ${selectedYear}`;
                }
              }
            } catch (e) {
              console.error('Error formatting date:', e, item);
              // Keep default "Invalid Date" if all parsing fails
            }
            
            return (
              <TouchableOpacity key={index} activeOpacity={0.8} style={styles.chartDataItem}>
                <View style={styles.chartDataLeft}>
                  <View style={styles.chartDataIconContainer}>
                    <Ionicons name={isDailyView ? 'calendar-number' : 'calendar'} size={18} color="#3578C9" />
        </View>
                  <View>
                    <Text style={styles.chartDataLabel}>{dateLabel}</Text>
                    <Text style={styles.chartDataOrders}>{item.orders || 0} orders</Text>
                  </View>
                </View>
                <View style={styles.chartDataRight}>
                  <Text style={styles.chartDataValue}>{formatCurrency(item.revenue || 0)}</Text>
                  <View style={styles.chartDataBarContainer}>
                    <View style={[styles.chartDataBar, { width: `${percentage}%`, backgroundColor: '#3578C9' }]} />
                  </View>
                </View>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>
    );
  };

  // Render Recent Orders Table
  const renderRecentOrders = () => {
    const orders = dashboardData?.recent_orders || [];

    if (orders.length === 0) {
      return (
        <View style={styles.tableCard}>
          <Text style={styles.tableTitle}>Recent Orders</Text>
          <View style={styles.emptyStateContainer}>
            <Ionicons name="receipt-outline" size={64} color="#E0E0E0" />
            <Text style={styles.emptyTableText}>No recent orders</Text>
            <Text style={styles.emptyChartSubtext}>Recent orders will appear here</Text>
          </View>
        </View>
      );
    }

    const getStatusColor = (status) => {
      const colors = {
        'Pending': '#FFC107',
        'Processing': '#2196F3',
        'Out for Delivery': '#9C27B0',
        'Completed': '#4CAF50',
        'Cancelled': '#F44336'
      };
      return colors[status] || '#999';
    };
    
    return (
      <View style={styles.tableCard}>
        <Text style={styles.tableTitle}>Recent Orders</Text>
        <View style={styles.tableHeader}>
          <Text style={[styles.tableHeaderText, { flex: 1 }]}>Customer</Text>
          <Text style={[styles.tableHeaderText, { flex: 1 }]}>Amount</Text>
          <Text style={[styles.tableHeaderText, { flex: 1 }]}>Status</Text>
          <Text style={[styles.tableHeaderText, { flex: 1 }]}>Date</Text>
          <Text style={[styles.tableHeaderText, { flex: 0.5 }]}>View</Text>
          </View>
        {orders.map((order, index) => (
          <TouchableOpacity
            key={order.order_id || index}
            style={styles.tableRow}
            activeOpacity={0.7}
            onPress={() => navigation.navigate('Orders', { distributor, orderId: order.order_id })}
          >
            <View style={styles.tableRowContent}>
              <View style={styles.tableCellContainer}>
                <Ionicons name="person" size={16} color="#888" style={styles.tableCellIcon} />
                <Text style={[styles.tableCell, { flex: 1 }]} numberOfLines={1}>
                  {order.consumer_name || 'Unknown'}
                </Text>
          </View>
              <View style={styles.tableCellContainer}>
                <Ionicons name="cash" size={16} color="#4CAF50" style={styles.tableCellIcon} />
                <Text style={[styles.tableCell, { flex: 1, fontWeight: '600', color: '#4CAF50' }]}>
                  {formatCurrency(order.total_amount)}
                </Text>
          </View>
              <View style={[styles.statusBadge, { backgroundColor: getStatusColor(order.status) }]}>
                <Text style={styles.statusBadgeText}>{order.status}</Text>
          </View>
              <View style={styles.tableCellContainer}>
                <Ionicons name="calendar" size={14} color="#888" style={styles.tableCellIcon} />
                <Text style={[styles.tableCell, { flex: 1, fontSize: 11 }]}>
                  {new Date(order.order_date).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })}
                </Text>
        </View>
              <TouchableOpacity
                style={styles.viewButton}
                activeOpacity={0.7}
                onPress={() => navigation.navigate('Orders', { distributor, orderId: order.order_id })}
              >
                <LinearGradient colors={['#3578C9', '#3FE0E8']} style={styles.viewButtonGradient}>
                  <Ionicons name="eye" size={16} color="#FFFFFF" />
                </LinearGradient>
              </TouchableOpacity>
            </View>
          </TouchableOpacity>
        ))}
      </View>
    );
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#3578C9" />
        <Text style={styles.loadingText}>Loading dashboard...</Text>
      </View>
    );
  }

  return (
    <View style={styles.bg}>
      {/* Header */}
      <LinearGradient colors={["#3FE0E8", "#3578C9"]} style={styles.headerGradient}>
        <View style={styles.headerContent}>
          <TouchableOpacity 
            style={styles.menuButton} 
            onPress={openDrawer}
            disabled={drawerAnimating || menuVisible}
          >
            <Text style={styles.menuIcon}>☰</Text>
          </TouchableOpacity>
          <View style={styles.headerCenter}>
            <Text style={styles.headerText}>Dashboard</Text>
          </View>
          <View style={styles.headerRight}>
            <TouchableOpacity style={styles.bellWrap} onPress={() => navigation.navigate('DistributorNotification', { distributor })}>
              <Text style={styles.bell}>🔔</Text>
              {unreadCount > 0 && <View style={styles.badge}><Text style={styles.badgeText}>{unreadCount}</Text></View>}
            </TouchableOpacity>
            <Image source={require('../assets/Icon1.png')} style={styles.avatar} />
          </View>
        </View>
      </LinearGradient>

      {/* Drawer Menu */}
      <Modal visible={menuVisible} transparent animationType="none" onRequestClose={closeDrawer}>
        <View style={styles.drawerOverlay}>
          <Animated.View style={[styles.drawerPanel, { width: drawerWidth, transform: [{ translateX: drawerAnim.interpolate({ inputRange: [0,1], outputRange: [-drawerWidth, 0] }) }] }]}>
            <View style={styles.drawerHeaderFlat}>
              <View style={styles.drawerHeaderRow}>
                <View style={styles.drawerAvatarCircle}>
                  <Text style={{ color: '#7A73FF', fontWeight: 'bold' }}>PF</Text>
                </View>
                <View style={{ marginLeft: 10 }}>
                  <Text style={styles.drawerName}>{distributor?.name || 'Owner'}</Text>
                  <Text style={styles.drawerSub}>{distributor?.email || 'contact@pureflow.com'}</Text>
                </View>
              </View>
              </View>
            <ScrollView style={styles.menuCardScrollView} contentContainerStyle={styles.menuCard}>
            <TouchableOpacity style={[styles.menuRow, styles.activeRow]} onPress={() => navigateWithGuard('DistributorDB')}>
              <Text style={styles.menuIconLeft}>🏠</Text>
              <Text style={[styles.menuText, styles.activeText]}>Dashboard</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.menuRow} onPress={() => navigateWithGuard('Orders')}>
              <Text style={styles.menuIconLeft}>🛒</Text>
              <Text style={styles.menuText}>Orders</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.menuRow} onPress={() => navigateWithGuard('Inventory')}>
              <Text style={styles.menuIconLeft}>📦</Text>
              <Text style={styles.menuText}>Inventory</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.menuRow} onPress={() => navigateWithGuard('OnsiteOrdering')}>
              <Text style={styles.menuIconLeft}>🏪</Text>
              <Text style={styles.menuText}>Onsite Ordering</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.menuRow} onPress={() => navigateWithGuard('Messages')}>
              <Text style={styles.menuIconLeft}>✉️</Text>
              <Text style={styles.menuText}>Messages</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.menuRow} onPress={() => navigateWithGuard('Text')}>
              <Text style={styles.menuIconLeft}>💬</Text>
              <Text style={styles.menuText}>Text</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.menuRow} onPress={() => navigateWithGuard('Analytics')}>
              <Text style={styles.menuIconLeft}>📊</Text>
              <Text style={styles.menuText}>Analytics</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.menuRow} onPress={() => navigateWithGuard('Customers')}>
              <Text style={styles.menuIconLeft}>👥</Text>
              <Text style={styles.menuText}>Customers</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.menuRow} onPress={() => navigateWithGuard('Certificates')}>
              <Text style={styles.menuIconLeft}>📜</Text>
              <Text style={styles.menuText}>Certificates</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.menuRow} onPress={() => navigateWithGuard('Delivery')}>
              <Text style={styles.menuIconLeft}>🚚</Text>
              <Text style={styles.menuText}>Delivery</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.menuRow} onPress={() => navigateWithGuard('DeliveryRider')}>
              <Text style={styles.menuIconLeft}>🏍️</Text>
              <Text style={styles.menuText}>Delivery Rider</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.menuRow} onPress={() => navigateWithGuard('Settings')}>
              <Text style={styles.menuIconLeft}>⚙️</Text>
              <Text style={styles.menuText}>Settings</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.menuRow} onPress={() => navigateWithGuard('DistributorNotification')}>
              <Text style={styles.menuIconLeft}>🔔</Text>
              <Text style={styles.menuText}>Notifications</Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.menuRow} onPress={() => navigateWithGuard('Payments')}>
              <Text style={styles.menuIconLeft}>💳</Text>
              <Text style={styles.menuText}>Payments</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.menuRow, { borderBottomWidth: 0 }]}
              onPress={() => {
                if (isLoggingOut) return;
                Alert.alert(
                  'Logout',
                    'Are you sure you want to logout?',
                  [
                      { text: 'Cancel', style: 'cancel' },
                    {
                      text: 'Logout',
                      style: 'destructive',
                      onPress: async () => {
                        try {
                          setIsLoggingOut(true);
                          setMenuVisible(false);
                          await new Promise(resolve => setTimeout(resolve, 300));
                          navigation.reset({ index: 0, routes: [{ name: 'Home' }] });
                            setTimeout(() => setIsLoggingOut(false), 500);
                        } catch (error) {
                          console.error('Logout error:', error);
                            Alert.alert('Error', 'An error occurred during logout.');
                          setIsLoggingOut(false);
                        }
                        }
                      }
                  ]
                );
              }}
              disabled={isLoggingOut}
            >
              <Text style={styles.menuIconLeft}>{isLoggingOut ? '⏳' : '🚪'}</Text>
              <Text style={styles.menuText}>{isLoggingOut ? 'Logging out...' : 'Logout'}</Text>
            </TouchableOpacity>
            </ScrollView>
          </Animated.View>
          <Pressable style={{ flex: 1 }} onPress={() => { if (!drawerAnimating) closeDrawer(); }} />
        </View>
      </Modal>

      <Animated.ScrollView
        contentContainerStyle={styles.container}
        style={{ transform: [{ translateX: drawerAnim.interpolate({ inputRange: [0,1], outputRange: [0, 40] }) }, { scale: drawerAnim.interpolate({ inputRange: [0,1], outputRange: [1, 0.98] }) }] }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor="#3FE0E8" />}
      >
        {/* Today's Overview */}
        <Text style={styles.sectionHeader}>Today's Overview</Text>
        {renderTodaysOverview()}

        {/* Business Health */}
        <Text style={styles.sectionHeader}>Business Health</Text>
        {renderBusinessHealth()}

        {/* Charts */}
        <Text style={styles.sectionHeader}>Visual Charts</Text>
        {renderDoughnutChart()}
        {renderLineChart()}

        {/* Recent Orders */}
        <Text style={styles.sectionHeader}>Recent Orders</Text>
        {renderRecentOrders()}
      </Animated.ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  bg: { flex: 1, backgroundColor: '#f4f7fb' },
  headerGradient: { paddingTop: Platform.OS === 'ios' ? 54 : 32, paddingBottom: 18, borderBottomLeftRadius: 24, borderBottomRightRadius: 24, elevation: 4 },
  headerContent: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16 },
  menuButton: { padding: 8 },
  menuIcon: { fontSize: 24, color: '#fff', fontWeight: 'bold' },
  headerText: { fontSize: 19, fontWeight: 'bold', color: '#fff', letterSpacing: 0.2 },
  headerCenter: { alignItems: 'center' },
  headerRight: { flexDirection: 'row', alignItems: 'center' },
  bellWrap: { position: 'relative', marginRight: 10 },
  bell: { fontSize: 28, color: '#fff' },
  badge: { position: 'absolute', top: 2, right: 2, width: 10, height: 10, borderRadius: 5, backgroundColor: '#ff3b30', borderWidth: 1, borderColor: '#fff' },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: 'bold' },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#fff', marginRight: 6, borderWidth: 2, borderColor: '#3FE0E8' },
  container: { padding: 18, paddingBottom: 100 },
  sectionHeader: { fontSize: 22, fontWeight: 'bold', color: '#3578C9', marginBottom: 16, marginTop: 24, letterSpacing: 0.3, textTransform: 'uppercase' },
  overviewGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', marginBottom: 18 },
  statCardWrapper: { width: '48%', marginBottom: 14 },
  statCard: { borderRadius: 20, padding: 20, elevation: 4, shadowColor: '#3578C9', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 8, alignItems: 'center', minHeight: 140 },
  statIconContainer: { width: 56, height: 56, borderRadius: 28, justifyContent: 'center', alignItems: 'center', marginBottom: 12, elevation: 3, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.2, shadowRadius: 4 },
  statValue: { fontSize: 26, fontWeight: 'bold', color: '#222', marginBottom: 6 },
  statLabel: { fontSize: 13, color: '#666', fontWeight: '600', textAlign: 'center' },
  statDivider: { width: 40, height: 3, backgroundColor: '#3578C9', borderRadius: 2, marginTop: 8, opacity: 0.3 },
  healthGrid: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 18 },
  healthCardWrapper: { width: '48%' },
  healthCard: { borderRadius: 20, padding: 20, elevation: 5, shadowColor: '#3578C9', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.25, shadowRadius: 10, alignItems: 'center', minHeight: 160 },
  healthIconContainer: { width: 64, height: 64, borderRadius: 32, backgroundColor: 'rgba(255, 255, 255, 0.25)', justifyContent: 'center', alignItems: 'center', marginBottom: 12 },
  healthValue: { fontSize: 22, fontWeight: 'bold', color: '#FFFFFF', marginBottom: 6 },
  healthLabel: { fontSize: 13, color: 'rgba(255, 255, 255, 0.9)', fontWeight: '600', textAlign: 'center', marginBottom: 8 },
  healthTrend: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  healthTrendText: { fontSize: 11, color: 'rgba(255, 255, 255, 0.8)', fontWeight: '500', marginLeft: 4 },
  chartCard: { backgroundColor: '#fff', borderRadius: 20, padding: 20, marginBottom: 18, elevation: 4, shadowColor: '#3578C9', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 8 },
  chartHeader: { marginBottom: 16 },
  chartTitleRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  chartTitleIcon: { marginRight: 8 },
  chartTitle: { fontSize: 18, fontWeight: 'bold', color: '#222' },
  chartSubtitle: { fontSize: 13, color: '#888', fontWeight: '500' },
  chartFiltersRow: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 },
  filterContainer: { flexDirection: 'row', alignItems: 'center', marginRight: 8 },
  filterLabelInline: { fontSize: 14, color: '#222', marginRight: 8, fontWeight: '600' },
  pickerContainerInline: { backgroundColor: '#FFFFFF', borderRadius: 8, borderWidth: 1.5, borderColor: '#3578C9', minWidth: 120, maxWidth: 150 },
  pickerInline: { height: 40, color: '#222', fontSize: 14, fontWeight: '600' },
  filterButton: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#3578C9', paddingHorizontal: 14, paddingVertical: 8, borderRadius: 8, gap: 6 },
  filterButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '600' },
  chartLegend: { marginBottom: 16, alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', flexWrap: 'wrap' },
  legendItemInline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  legendLineIndicator: { width: 24, height: 3, backgroundColor: '#3578C9', borderRadius: 2 },
  legendAreaIndicator: { width: 16, height: 16, backgroundColor: '#3578C9', borderRadius: 4, opacity: 0.2 },
  legendTextInline: { fontSize: 13, color: '#666', fontWeight: '500' },
  filterIndicator: { backgroundColor: '#E3F2FD', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, marginTop: 8 },
  filterIndicatorText: { fontSize: 12, color: '#3578C9', fontWeight: '600' },
  chartTotalBadge: { backgroundColor: '#E3F2FD', borderRadius: 12, padding: 12, alignItems: 'center', minWidth: 70 },
  chartTotalText: { fontSize: 20, fontWeight: 'bold', color: '#3578C9' },
  chartTotalLabel: { fontSize: 11, color: '#888', marginTop: 2 },
  chartContent: { flexDirection: 'column', alignItems: 'center', justifyContent: 'center' },
  doughnutContainer: { alignItems: 'center', justifyContent: 'center', marginVertical: 10 },
  doughnutWrapper: { 
    backgroundColor: '#F8F9FA', 
    borderRadius: 80, 
    padding: 12,
    elevation: 2,
    shadowColor: '#3578C9',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 8
  },
  legendContainer: { width: '100%', marginTop: 16, paddingHorizontal: 8 },
  legendItem: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, paddingVertical: 10, paddingHorizontal: 12, backgroundColor: '#FFFFFF', borderRadius: 12, borderWidth: 1.5, borderColor: '#F0F0F0', elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.1, shadowRadius: 3 },
  legendColorWrapper: { position: 'relative', marginRight: 12 },
  legendColor: { width: 20, height: 20, borderRadius: 10, justifyContent: 'center', alignItems: 'center', elevation: 3, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.25, shadowRadius: 3 },
  legendColorInner: { width: 12, height: 12, borderRadius: 6, opacity: 0.6 },
  legendColorRing: { position: 'absolute', width: 24, height: 24, borderRadius: 12, borderWidth: 2, top: -2, left: -2, opacity: 0.3 },
  legendText: { flex: 1 },
  legendLabel: { fontSize: 14, fontWeight: '700', color: '#222', marginBottom: 3 },
  legendStats: { flexDirection: 'row', alignItems: 'center', marginTop: 3 },
  legendCountBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, marginRight: 5 },
  legendCount: { fontSize: 12, fontWeight: 'bold' },
  legendPercentage: { fontSize: 11, fontWeight: '600' },
  emptyStateContainer: { alignItems: 'center', justifyContent: 'center', paddingVertical: 40 },
  emptyChartText: { textAlign: 'center', color: '#888', fontSize: 16, fontWeight: '600', marginTop: 16 },
  emptyChartSubtext: { textAlign: 'center', color: '#BBB', fontSize: 13, marginTop: 8 },
  emptyTableText: { textAlign: 'center', color: '#888', fontSize: 16, fontWeight: '600', marginTop: 16 },
  chartFilters: { marginBottom: 16 },
  filterRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 12 },
  filterLabel: { fontSize: 14, fontWeight: '600', color: '#222', marginRight: 10, width: 60 },
  pickerContainer: { flex: 1, backgroundColor: '#F8F9FA', borderRadius: 12, borderWidth: 1.5, borderColor: '#E0E0E0', overflow: 'hidden' },
  picker: { height: 45 },
  viewToggle: { backgroundColor: '#3578C9', paddingVertical: 12, paddingHorizontal: 20, borderRadius: 10, alignItems: 'center', marginTop: 8, elevation: 2, shadowColor: '#3578C9', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.3, shadowRadius: 4 },
  viewToggleText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  lineChartContainer: { alignItems: 'center', marginVertical: 20, backgroundColor: '#FFFFFF', borderRadius: 20, padding: 20, borderWidth: 1, borderColor: '#E8F4FD', elevation: 2, shadowColor: '#3578C9', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.1, shadowRadius: 6 },
  chartDataList: { marginTop: 20 },
  chartDataItem: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 16, paddingHorizontal: 16, marginBottom: 10, backgroundColor: '#F8F9FA', borderRadius: 14, borderWidth: 1, borderColor: '#E8F4FD', elevation: 1, shadowColor: '#3578C9', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.05, shadowRadius: 2 },
  chartDataLeft: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  chartDataIconContainer: { width: 40, height: 40, borderRadius: 20, backgroundColor: '#E3F2FD', justifyContent: 'center', alignItems: 'center', marginRight: 12 },
  chartDataLabel: { fontSize: 15, color: '#222', fontWeight: '700', marginBottom: 4 },
  chartDataOrders: { fontSize: 12, color: '#888', fontWeight: '500' },
  chartDataRight: { alignItems: 'flex-end', flex: 1 },
  chartDataValue: { fontSize: 16, fontWeight: 'bold', color: '#3578C9', marginBottom: 6 },
  chartDataBarContainer: { width: 100, height: 4, backgroundColor: '#E0E0E0', borderRadius: 2, overflow: 'hidden' },
  chartDataBar: { height: '100%', borderRadius: 2 },
  tableCard: { backgroundColor: '#fff', borderRadius: 20, padding: 20, marginBottom: 18, elevation: 4, shadowColor: '#3578C9', shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.15, shadowRadius: 8 },
  tableTitle: { fontSize: 20, fontWeight: 'bold', color: '#222', marginBottom: 18 },
  tableHeader: { flexDirection: 'row', paddingVertical: 14, paddingHorizontal: 12, backgroundColor: '#F8F9FA', borderRadius: 12, marginBottom: 12 },
  tableHeaderText: { fontSize: 13, fontWeight: '700', color: '#3578C9', textTransform: 'uppercase', letterSpacing: 0.5 },
  tableRow: { marginBottom: 10, borderRadius: 12, backgroundColor: '#F8F9FA', overflow: 'hidden' },
  tableRowContent: { flexDirection: 'row', alignItems: 'center', paddingVertical: 14, paddingHorizontal: 12 },
  tableCellContainer: { flexDirection: 'row', alignItems: 'center', flex: 1 },
  tableCellIcon: { marginRight: 6 },
  tableCell: { fontSize: 13, color: '#222', flex: 1 },
  statusBadge: { paddingVertical: 6, paddingHorizontal: 12, borderRadius: 16, flex: 1, alignItems: 'center', elevation: 2, shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.2, shadowRadius: 2 },
  statusBadgeText: { fontSize: 11, fontWeight: '700', color: '#fff', letterSpacing: 0.3 },
  viewButton: { padding: 2 },
  viewButtonGradient: { width: 36, height: 36, borderRadius: 18, justifyContent: 'center', alignItems: 'center', elevation: 3, shadowColor: '#3578C9', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.3, shadowRadius: 4 },
  loadingContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: '#f4f7fb' },
  loadingText: { marginTop: 10, fontSize: 18, color: '#3578C9' },
  drawerOverlay: { flex: 1, flexDirection: 'row' },
  drawerPanel: { width: 290, height: '100%', backgroundColor: '#fff', paddingHorizontal: 0, paddingVertical: 0, borderTopRightRadius: 22, borderBottomRightRadius: 22, overflow: 'hidden', elevation: 6, flexDirection: 'column' },
  drawerHeaderFlat: { marginTop: 12, marginHorizontal: 12, borderRadius: 12, padding: 16, backgroundColor: '#fff', elevation: 2, flexShrink: 0 },
  drawerHeaderRow: { flexDirection: 'row', alignItems: 'center' },
  drawerAvatarCircle: { width: 48, height: 48, borderRadius: 24, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  drawerName: { fontSize: 16, fontWeight: 'bold', color: '#222' },
  drawerSub: { fontSize: 12, color: '#888' },
  menuCardScrollView: { flex: 1 },
  menuCard: { backgroundColor: 'transparent', borderRadius: 0, marginTop: 0, marginHorizontal: 0, paddingVertical: 8, paddingHorizontal: 0, elevation: 0, paddingBottom: 20 },
  menuRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: 16, paddingHorizontal: 16, borderBottomWidth: 1, borderBottomColor: '#eee' },
  menuIconLeft: { width: 30, textAlign: 'center', marginRight: 10, fontSize: 18 },
  menuText: { fontSize: 18, color: '#444', fontWeight: '600' },
  activeRow: { backgroundColor: '#EEF0FF' },
  activeText: { color: '#7A73FF', fontWeight: '600' }
});
