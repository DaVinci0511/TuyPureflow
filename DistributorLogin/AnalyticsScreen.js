import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  ActivityIndicator,
  RefreshControl,
  Alert,
  Dimensions
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { API_BASE_URL } from '../config/api';
import Svg, { Path, G, Text as SvgText, Defs, LinearGradient as SvgLinearGradient, Stop, Line, Circle } from 'react-native-svg';

const { width } = Dimensions.get('window');

export default function AnalyticsScreen({ navigation, route }) {
  const distributor = route?.params?.distributor;
  const [analytics, setAnalytics] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [selectedPeriod, setSelectedPeriod] = useState('30');
  const [demandPrediction, setDemandPrediction] = useState(null);
  const [loadingPrediction, setLoadingPrediction] = useState(false);

  useEffect(() => {
    if (distributor?.distributor_id) {
      fetchAnalytics();
      fetchDemandPrediction();
    }
  }, [distributor, selectedPeriod]);

  const fetchAnalytics = async () => {
    try {
      const response = await fetch(
        `${API_BASE_URL}/get_analytics.php?distributor_id=${distributor.distributor_id}&period=${selectedPeriod}`
      );
      
      // Get raw response text first to handle non-JSON responses
      const rawText = await response.text();
      let data = null;
      
      try {
        data = rawText ? JSON.parse(rawText) : null;
      } catch (parseError) {
        // Server returned HTML or non-JSON (likely an error page)
        console.error('Non-JSON response from server:', rawText?.slice(0, 200));
        Alert.alert('Error', `Server error: ${response.status} ${response.statusText}. Please check if the server is running correctly.`);
        setLoading(false);
        return;
      }
      
      if (!data) {
        Alert.alert('Error', 'Empty response from server.');
        setLoading(false);
        return;
      }
      
      if (data.success) {
        setAnalytics(data.analytics);
      } else {
        Alert.alert('Error', data.error || 'Failed to fetch analytics');
      }
    } catch (error) {
      console.log('Error fetching analytics:', error);
      Alert.alert('Error', error.message || 'Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const fetchDemandPrediction = async () => {
    if (!distributor?.distributor_id) return;
    
    try {
      setLoadingPrediction(true);
      const url = `${API_BASE_URL}/get_demand_prediction.php?distributor_id=${distributor.distributor_id}&t=${Date.now()}`;
      const response = await fetch(url);
      
      // Get raw response text first to handle non-JSON responses
      const rawText = await response.text();
      let data = null;
      
      try {
        data = rawText ? JSON.parse(rawText) : null;
      } catch (parseError) {
        console.error('Non-JSON response from demand prediction:', rawText?.slice(0, 200));
        // Don't show alert for demand prediction errors, just log
        setLoadingPrediction(false);
        return;
      }
      
      if (data && data.success) {
        setDemandPrediction(data);
      }
    } catch (error) {
      console.error('Error fetching demand prediction:', error);
    } finally {
      setLoadingPrediction(false);
    }
  };

  const onRefresh = async () => {
    setRefreshing(true);
    await Promise.all([fetchAnalytics(), fetchDemandPrediction()]);
    setRefreshing(false);
  };

  const formatCurrency = (amount) => {
    const num = Number(amount);
    if (isNaN(num) || num === null || num === undefined) return '₱0.00';
    return `₱${num.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  };

  const formatNumber = (num) => {
    const number = Number(num);
    if (isNaN(number) || number === null || number === undefined) return '0';
    return number.toLocaleString('en-PH');
  };

  const getGrowthColor = (growth) => {
    if (growth > 0) return '#4CAF50';
    if (growth < 0) return '#F44336';
    return '#FF9800';
  };

  const getGrowthIcon = (growth) => {
    if (growth > 0) return 'trending-up';
    if (growth < 0) return 'trending-down';
    return 'remove';
  };

  const renderMetricCard = (title, value, subtitle, icon, color = '#3578C9') => (
    <View style={styles.metricCard}>
      <View style={styles.metricHeader}>
        <Ionicons name={icon} size={24} color={color} />
        <Text style={styles.metricTitle}>{title}</Text>
      </View>
      <Text style={[styles.metricValue, { color }]}>{value}</Text>
      {subtitle && <Text style={styles.metricSubtitle}>{subtitle}</Text>}
    </View>
  );

  const renderGrowthCard = (title, current, growthPercentage, context, icon, isCurrency = true) => {
    const growth = growthPercentage || 0;
    const growthColor = getGrowthColor(growth);
    const growthIcon = getGrowthIcon(growth);
    
    return (
      <View style={styles.growthCard}>
        <View style={styles.growthHeader}>
          <Ionicons name={icon} size={20} color="#3578C9" />
          <Text style={styles.growthTitle}>{title}</Text>
        </View>
        <Text style={styles.growthCurrent}>
          {isCurrency ? formatCurrency(current) : formatNumber(current)}
        </Text>
        <View style={styles.growthIndicator}>
          <Ionicons name={growthIcon} size={16} color={growthColor} />
          <Text style={[styles.growthText, { color: growthColor }]}>
            {growth > 0 ? '+' : ''}{growth.toFixed(1)}%
          </Text>
        </View>
        {context && (
          <Text style={styles.growthContext}>{context}</Text>
        )}
      </View>
    );
  };

  const renderPredictionCard = () => {
    if (!analytics?.predictions) return null;
    
    const { predictions } = analytics;
    const trendColor = predictions.trend_direction === 'up' ? '#4CAF50' : '#F44336';
    const trendIcon = predictions.trend_direction === 'up' ? 'trending-up' : 'trending-down';
    
    return (
      <View style={styles.predictionCard}>
        <View style={styles.predictionHeader}>
          <Ionicons name="analytics" size={24} color="#FF6B35" />
          <Text style={styles.predictionTitle}>Revenue Prediction</Text>
        </View>
        <Text style={styles.predictionValue}>
          {formatCurrency(predictions.predicted_revenue)}
        </Text>
        <Text style={styles.predictionSubtitle}>Next 7 days</Text>
        <View style={styles.predictionTrend}>
          <Ionicons name={trendIcon} size={16} color={trendColor} />
          <Text style={[styles.predictionTrendText, { color: trendColor }]}>
            {predictions.growth_rate > 0 ? '+' : ''}{predictions.growth_rate.toFixed(1)}% growth rate
          </Text>
        </View>
      </View>
    );
  };

  const renderTopProducts = () => {
    if (!analytics?.top_products?.length) return null;
    
    return (
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Top Selling Products</Text>
        {analytics.top_products.slice(0, 5).map((product, index) => (
          <View key={index} style={styles.productItem}>
            <View style={styles.productRank}>
              <Text style={styles.rankText}>{index + 1}</Text>
            </View>
            <View style={styles.productInfo}>
              <Text style={styles.productName}>{product.container_name || product.Container_Name}</Text>
              <Text style={styles.productStats}>
                {formatNumber(product.total_quantity)} units • {formatCurrency(product.total_revenue)}
              </Text>
            </View>
          </View>
        ))}
      </View>
    );
  };

  const renderInventoryAlert = () => {
    if (!analytics?.inventory_analytics) return null;
    
    const { low_stock_count, total_items } = analytics.inventory_analytics;
    if (low_stock_count === 0) return null;
    
    return (
      <View style={styles.alertCard}>
        <Ionicons name="warning" size={24} color="#FF9800" />
        <View style={styles.alertContent}>
          <Text style={styles.alertTitle}>Inventory Alert</Text>
          <Text style={styles.alertText}>
            {low_stock_count} out of {total_items} items need restocking
          </Text>
        </View>
      </View>
    );
  };

  const renderDailySalesAreaChart = () => {
    if (!analytics?.daily_trend?.length) return null;
    
    // Get last 30 days of data
    const chartData = analytics.daily_trend.slice(-30);
    if (chartData.length === 0) return null;
    
    // Chart dimensions
    const chartWidth = width - 80; // Account for padding
    const chartHeight = 200;
    const paddingTop = 20;
    const paddingBottom = 30;
    const paddingLeft = 50;
    const paddingRight = 20;
    const graphWidth = chartWidth - paddingLeft - paddingRight;
    const graphHeight = chartHeight - paddingTop - paddingBottom;
    
    // Calculate max revenue for scaling
    const maxRevenue = Math.max(...chartData.map(day => parseFloat(day.revenue) || 0), 1);
    
    // Process data points
    const points = chartData.map((day, index) => {
      const revenue = parseFloat(day.revenue) || 0;
      const x = paddingLeft + (index / (chartData.length - 1 || 1)) * graphWidth;
      const y = paddingTop + graphHeight - (revenue / maxRevenue) * graphHeight;
      return { x, y, revenue, date: day.date };
    });
    
    // Build area path (filled area under the line)
    let areaPath = '';
    if (points.length > 0) {
      areaPath = `M ${points[0].x} ${paddingTop + graphHeight}`;
      points.forEach(point => {
        areaPath += ` L ${point.x} ${point.y}`;
      });
      areaPath += ` L ${points[points.length - 1].x} ${paddingTop + graphHeight} Z`;
    }
    
    // Build line path
    let linePath = '';
    if (points.length > 0) {
      linePath = `M ${points[0].x} ${points[0].y}`;
      points.slice(1).forEach(point => {
        linePath += ` L ${point.x} ${point.y}`;
      });
    }
    
    // X-axis labels (show every 5th day to avoid crowding)
    const xAxisLabels = [];
    const labelInterval = Math.max(1, Math.floor(chartData.length / 6));
    chartData.forEach((day, index) => {
      if (index % labelInterval === 0 || index === chartData.length - 1) {
        const date = new Date(day.date);
        const dayNum = date.getDate();
        const month = date.toLocaleDateString('en-US', { month: 'short' });
        const x = paddingLeft + (index / (chartData.length - 1 || 1)) * graphWidth;
        xAxisLabels.push({ x, label: `${dayNum} ${month}` });
      }
    });
    
    // Y-axis labels (show 5 labels)
    const yAxisLabels = [];
    const yLabelCount = 5;
    for (let i = 0; i <= yLabelCount; i++) {
      const value = (maxRevenue / yLabelCount) * (yLabelCount - i);
      const y = paddingTop + (i / yLabelCount) * graphHeight;
      yAxisLabels.push({ y, value });
    }
    
    return (
      <View style={styles.sectionCard}>
        <Text style={styles.sectionTitle}>Daily Sales Trend (Last 30 Days)</Text>
        <View style={styles.areaChartContainer}>
          <Svg width={chartWidth} height={chartHeight}>
            <Defs>
              <SvgLinearGradient id="salesAreaGradient" x1="0%" y1="0%" x2="0%" y2="100%">
                <Stop offset="0%" stopColor="#3578C9" stopOpacity="0.3" />
                <Stop offset="100%" stopColor="#3578C9" stopOpacity="0.05" />
              </SvgLinearGradient>
            </Defs>
            
            {/* Grid lines */}
            {yAxisLabels.map((label, index) => (
              <Line
                key={`grid-${index}`}
                x1={paddingLeft}
                y1={label.y}
                x2={paddingLeft + graphWidth}
                y2={label.y}
                stroke="#E0E0E0"
                strokeWidth="1"
                strokeDasharray="4,4"
              />
            ))}
            
            {/* Area fill */}
            {areaPath && (
              <Path
                d={areaPath}
                fill="url(#salesAreaGradient)"
              />
            )}
            
            {/* Line */}
            {linePath && (
              <Path
                d={linePath}
                fill="none"
                stroke="#3578C9"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            )}
            
            {/* Data points */}
            {points.map((point, index) => (
              <Circle
                key={`point-${index}`}
                cx={point.x}
                cy={point.y}
                r="4"
                fill="#3578C9"
                stroke="#fff"
                strokeWidth="2"
              />
            ))}
            
            {/* Y-axis labels */}
            {yAxisLabels.map((label, index) => (
              <G key={`y-label-${index}`}>
                <SvgText
                  x={paddingLeft - 10}
                  y={label.y + 4}
                  fontSize="10"
                  fill="#666"
                  textAnchor="end"
                >
                  {formatCurrency(label.value)}
                </SvgText>
              </G>
            ))}
            
            {/* X-axis labels */}
            {xAxisLabels.map((label, index) => (
              <G key={`x-label-${index}`}>
                <SvgText
                  x={label.x}
                  y={chartHeight - paddingBottom + 15}
                  fontSize="10"
                  fill="#666"
                  textAnchor="middle"
                >
                  {label.label}
                </SvgText>
              </G>
            ))}
          </Svg>
              </View>
        
        {/* Summary stats */}
        <View style={styles.chartSummary}>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Total (30 days)</Text>
            <Text style={styles.summaryValue}>
              {formatCurrency(chartData.reduce((sum, day) => sum + (parseFloat(day.revenue) || 0), 0))}
            </Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Average Daily</Text>
            <Text style={styles.summaryValue}>
              {formatCurrency(chartData.reduce((sum, day) => sum + (parseFloat(day.revenue) || 0), 0) / chartData.length)}
            </Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={styles.summaryLabel}>Peak Day</Text>
            <Text style={styles.summaryValue}>
              {formatCurrency(maxRevenue)}
            </Text>
          </View>
        </View>
      </View>
    );
  };

  const renderTopSellingContainers = () => {
    const containers = analytics?.top_selling_containers || [];
    if (!containers || containers.length === 0) return null;

    return (
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <Ionicons name="cube-outline" size={24} color="#3578C9" />
          <Text style={styles.sectionTitle}>Top Selling Containers</Text>
        </View>
        <View style={styles.listContainer}>
          {containers.map((container, index) => (
            <View key={container.container_id || index} style={styles.listItem}>
              <View style={styles.rankBadge}>
                <Text style={styles.rankText}>#{index + 1}</Text>
              </View>
              <View style={styles.listItemContent}>
                <Text style={styles.listItemTitle}>{container.container_name}</Text>
                {container.container_type && (
                  <Text style={styles.listItemSubtitle}>{container.container_type}</Text>
                )}
                <View style={styles.listItemStats}>
                  <View style={styles.statItem}>
                    <Ionicons name="cart-outline" size={14} color="#666" />
                    <Text style={styles.statText}>
                      {parseInt(container.total_quantity_sold || 0)} sold
                    </Text>
                  </View>
                  <View style={styles.statItem}>
                    <Ionicons name="cash-outline" size={14} color="#666" />
                    <Text style={styles.statText}>
                      {formatCurrency(container.total_revenue || 0)}
                    </Text>
                  </View>
                  <View style={styles.statItem}>
                    <Ionicons name="receipt-outline" size={14} color="#666" />
                    <Text style={styles.statText}>
                      {parseInt(container.order_count || 0)} orders
                    </Text>
                  </View>
                </View>
              </View>
            </View>
          ))}
        </View>
      </View>
    );
  };

  const renderMostActiveCustomers = () => {
    const customers = analytics?.most_active_customers || [];
    if (!customers || customers.length === 0) return null;

    return (
      <View style={styles.sectionCard}>
        <View style={styles.sectionHeader}>
          <Ionicons name="people-outline" size={24} color="#3578C9" />
          <Text style={styles.sectionTitle}>Most Active Customers</Text>
        </View>
        <View style={styles.listContainer}>
          {customers.map((customer, index) => (
            <View key={customer.consumer_id || index} style={styles.listItem}>
              <View style={[styles.rankBadge, index === 0 && styles.rankBadgeGold]}>
                {index === 0 ? (
                  <Ionicons name="trophy" size={16} color="#fff" />
                ) : (
                  <Text style={styles.rankText}>#{index + 1}</Text>
                )}
              </View>
              <View style={styles.listItemContent}>
                <Text style={styles.listItemTitle}>
                  {customer.full_name || `${customer.first_name || ''} ${customer.last_name || ''}`.trim() || 'Customer'}
                </Text>
                {customer.email && (
                  <Text style={styles.listItemSubtitle}>{customer.email}</Text>
                )}
                <View style={styles.listItemStats}>
                  <View style={styles.statItem}>
                    <Ionicons name="receipt-outline" size={14} color="#666" />
                    <Text style={styles.statText}>
                      {parseInt(customer.total_orders || 0)} orders
                    </Text>
                  </View>
                  <View style={styles.statItem}>
                    <Ionicons name="cash-outline" size={14} color="#666" />
                    <Text style={styles.statText}>
                      {formatCurrency(customer.total_spent || 0)}
                    </Text>
                  </View>
                  {customer.avg_order_value && (
                    <View style={styles.statItem}>
                      <Ionicons name="trending-up-outline" size={14} color="#666" />
                      <Text style={styles.statText}>
                        Avg: {formatCurrency(customer.avg_order_value)}
                      </Text>
                    </View>
                  )}
                </View>
              </View>
            </View>
          ))}
        </View>
      </View>
    );
  };

  const renderDemandPrediction = () => {
    if (loadingPrediction) {
      return (
        <View style={styles.demandPredictionCard}>
          <LinearGradient colors={["#3FE0E8", "#3578C9"]} style={styles.demandPredictionGradientHeader}>
            <View style={styles.demandPredictionHeaderContent}>
              <Ionicons name="trending-up" size={28} color="#fff" />
              <View style={styles.demandPredictionTitleWrapper}>
                <Text style={styles.demandPredictionTitleWhite}>Demand Prediction</Text>
                <Text style={styles.demandPredictionSubtitleWhite}>30-Day Forecast</Text>
              </View>
            </View>
          </LinearGradient>
          <View style={styles.demandPredictionContent}>
            <ActivityIndicator size="large" color="#3578C9" style={{ marginVertical: 30 }} />
            <Text style={styles.loadingText}>Loading forecast...</Text>
          </View>
        </View>
      );
    }

    if (!demandPrediction || !demandPrediction.forecast || demandPrediction.forecast.length === 0) {
      return (
        <View style={styles.demandPredictionCard}>
          <LinearGradient colors={["#3FE0E8", "#3578C9"]} style={styles.demandPredictionGradientHeader}>
            <View style={styles.demandPredictionHeaderContent}>
              <View style={styles.demandPredictionIconContainer}>
                <Ionicons name="trending-up" size={28} color="#fff" />
              </View>
              <View style={styles.demandPredictionTitleWrapper}>
                <Text style={styles.demandPredictionTitleWhite}>Demand Prediction</Text>
                <Text style={styles.demandPredictionSubtitleWhite}>30-Day Forecast</Text>
              </View>
            </View>
          </LinearGradient>
          <View style={styles.demandPredictionContent}>
            <View style={styles.dataWarning}>
              <Ionicons name="information-circle" size={24} color="#FF9800" />
              <View style={{ marginLeft: 12, flex: 1 }}>
                <Text style={styles.dataWarningTitle}>Insufficient Data</Text>
                <Text style={styles.dataWarningText}>
                  Need at least a few days of order history to generate predictions. Once consumers start placing orders, MAPE features will appear here.
                </Text>
              </View>
            </View>
          </View>
        </View>
      );
    }

    const { forecast, mape, peak_days, summary, mape_value } = demandPrediction;
    // PRIMARY: Use mape_value from backend (Advanced Algorithm MAPE - Exponential Smoothing with Trend)
    // This matches web implementation which uses Advanced Algorithm for display
    // FALLBACK: Use mape.advanced directly, then best_mape, then best_algorithm selection
    const mapeValue = mape_value ?? (mape?.advanced ?? (mape?.best_mape ?? (mape?.[mape?.best_algorithm || 'advanced'] ?? null)));
    const bestAlgorithm = mape?.best_algorithm || 'advanced';
    const hasMAPE = mapeValue !== null && mapeValue !== undefined;
    const topPeakDays = peak_days?.slice(0, 5) || [];
    const next7Days = forecast.slice(0, 7);
    const mapeColor = hasMAPE ? (mapeValue < 10 ? '#4CAF50' : mapeValue < 20 ? '#2196F3' : mapeValue < 30 ? '#FF9800' : '#F44336') : '#999';

    return (
      <View style={styles.demandPredictionCard}>
        {/* Gradient Header */}
        <LinearGradient colors={["#3FE0E8", "#3578C9"]} style={styles.demandPredictionGradientHeader}>
          <View style={styles.demandPredictionHeaderContent}>
            <View style={styles.demandPredictionIconContainer}>
              <Ionicons name="trending-up" size={28} color="#fff" />
            </View>
            <View style={styles.demandPredictionTitleWrapper}>
              <Text style={styles.demandPredictionTitleWhite}>Demand Prediction</Text>
              <Text style={styles.demandPredictionSubtitleWhite}>30-Day Forecast</Text>
            </View>
            {hasMAPE ? (
            <View style={[styles.mapeBadgeNew, { backgroundColor: 'rgba(255,255,255,0.25)' }]}>
              <Text style={styles.mapeLabelWhite}>MAPE</Text>
                <Text style={[styles.mapeValueWhite, { color: '#fff' }]}>
                  {mapeValue.toFixed(2)}%
              </Text>
              <View style={[styles.mapeStatusDot, { backgroundColor: mapeColor }]} />
            </View>
            ) : (
              <View style={[styles.mapeBadgeNew, { backgroundColor: 'rgba(255,255,255,0.15)' }]}>
                <Text style={styles.mapeLabelWhite}>MAPE</Text>
                <Text style={[styles.mapeValueWhite, { color: 'rgba(255,255,255,0.7)' }]}>
                  {demandPrediction?.mape_status?.has_minimum_data ? 'N/A' : 'Need Data'}
                </Text>
          </View>
            )}
          </View>
          {hasMAPE ? (
          <View style={styles.mapeStatusBar}>
            <Text style={styles.mapeStatusText}>
              {mapeValue < 10 ? 'Excellent Accuracy' : mapeValue < 20 ? 'Good Accuracy' : mapeValue < 30 ? 'Fair Accuracy' : 'Needs Improvement'}
            </Text>
          </View>
          ) : demandPrediction?.mape_status && (
          <View style={styles.mapeStatusBar}>
            <Text style={styles.mapeStatusText}>
              {demandPrediction.mape_status.message || `Need at least 14 days of order history. Currently have ${demandPrediction.historical_days || 0} day(s).`}
            </Text>
          </View>
          )}
        </LinearGradient>

        <View style={styles.demandPredictionContent}>
          {/* Summary Stats Cards */}
          <View style={styles.demandPredictionSummary}>
            <LinearGradient colors={["#E3F2FD", "#BBDEFB"]} style={styles.summaryCard}>
              <Ionicons name="calendar-outline" size={24} color="#2196F3" />
              <Text style={styles.summaryCardValue}>{formatCurrency(summary?.total_30day_forecast || 0)}</Text>
              <Text style={styles.summaryCardLabel}>30-Day Total</Text>
            </LinearGradient>
            
            <LinearGradient colors={["#F3E5F5", "#E1BEE7"]} style={styles.summaryCard}>
              <Ionicons name="today-outline" size={24} color="#9C27B0" />
              <Text style={styles.summaryCardValue}>{formatCurrency(summary?.avg_daily_forecast || 0)}</Text>
              <Text style={styles.summaryCardLabel}>Avg Daily</Text>
            </LinearGradient>
            
            <LinearGradient colors={["#FFF3E0", "#FFE0B2"]} style={styles.summaryCard}>
              <Ionicons name="trending-up-outline" size={24} color="#FF9800" />
              <Text style={styles.summaryCardValue}>{formatCurrency(summary?.max_daily_forecast || 0)}</Text>
              <Text style={styles.summaryCardLabel}>Peak Day</Text>
            </LinearGradient>
          </View>

          {/* Next 7 Days Forecast */}
          <View style={styles.forecastSection}>
            <View style={styles.forecastSectionHeader}>
              <Ionicons name="calendar" size={20} color="#3578C9" />
              <Text style={styles.demandPredictionSubheader}>Next 7 Days Forecast</Text>
            </View>
            <View style={styles.forecastList}>
              {next7Days.map((day, index) => {
                const isPeak = day.is_peak_day;
                const date = new Date(day.date);
                const dayName = date.toLocaleDateString('en-US', { weekday: 'short' });
                const dayNum = date.getDate();
                const month = date.toLocaleDateString('en-US', { month: 'short' });
                const dayMAPE = day.mape;
                const mapeColor = dayMAPE < 10 ? '#4CAF50' : dayMAPE < 20 ? '#2196F3' : dayMAPE < 30 ? '#FF9800' : '#F44336';
                
                return (
                  <View key={index} style={[styles.forecastItemNew, isPeak && styles.forecastItemPeakNew, index < next7Days.length - 1 && { marginBottom: 10 }]}>
                    <View style={styles.forecastDateNew}>
                      <View style={styles.forecastDayCircle}>
                        <Text style={styles.forecastDayNameNew}>{dayName.substring(0, 2)}</Text>
                      </View>
                      <View style={styles.forecastDateInfo}>
                        <Text style={styles.forecastDayNumNew}>{dayNum} {month}</Text>
                        {isPeak && (
                          <View style={styles.peakTag}>
                            <Ionicons name="flame" size={12} color="#FF6B35" />
                            <Text style={styles.peakTagText}>Peak</Text>
                          </View>
                        )}
                        {dayMAPE !== null && dayMAPE !== undefined && (
                          <View style={styles.mapeTag}>
                            <Ionicons name="stats-chart" size={10} color={mapeColor} />
                            <Text style={[styles.mapeTagText, { color: mapeColor }]}>
                              MAPE: {dayMAPE.toFixed(1)}%
                            </Text>
                          </View>
                        )}
                      </View>
                    </View>
                    <View style={styles.forecastValueNew}>
                      <Text style={[styles.forecastAmountNew, isPeak && styles.forecastAmountPeakNew]}>
                        {formatCurrency(day.advanced_forecast)}
                      </Text>
                      <View style={[styles.forecastBar, isPeak && styles.forecastBarPeak, 
                        { width: `${Math.min(100, (parseFloat(day.advanced_forecast) / (summary?.max_daily_forecast || 1)) * 100)}%` }]} />
                    </View>
                  </View>
                );
              })}
            </View>
          </View>

          {/* Full 30-Day Forecast with MAPE - Table Format */}
          {forecast && forecast.length > 0 && (
            <View style={styles.fullForecastSection}>
              <View style={styles.forecastSectionHeader}>
                <Ionicons name="calendar-outline" size={20} color="#3578C9" />
                <Text style={styles.demandPredictionSubheader}>30-Day Forecast with MAPE</Text>
                {demandPrediction.historical_days < 15 && (
                  <View style={styles.dataWarning}>
                    <Ionicons name="information-circle" size={14} color="#FF9800" />
                    <Text style={styles.dataWarningText}>
                      Limited data ({demandPrediction.historical_days} days) - MAPE may be unavailable
                    </Text>
                  </View>
                )}
              </View>
              
              {/* Table Header */}
              <View style={styles.forecastTableHeader}>
                <Text style={styles.tableHeaderText}>Date</Text>
                <Text style={styles.tableHeaderText}>Forecast</Text>
                <Text style={styles.tableHeaderText}>MAPE</Text>
              </View>

              {/* Table Body */}
              <View style={styles.fullForecastList}>
                {forecast.map((day, index) => {
                  const isPeak = day.is_peak_day;
                  const date = new Date(day.date);
                  const dayName = date.toLocaleDateString('en-US', { weekday: 'short' });
                  const dayNum = date.getDate();
                  const month = date.toLocaleDateString('en-US', { month: 'short' });
                  const dayMAPE = day.mape;
                  const mapeColor = dayMAPE !== null && dayMAPE !== undefined 
                    ? (dayMAPE < 10 ? '#4CAF50' : dayMAPE < 20 ? '#2196F3' : dayMAPE < 30 ? '#FF9800' : '#F44336')
                    : '#999';
                  
                  return (
                    <View key={index} style={[styles.forecastTableRow, isPeak && styles.forecastTableRowPeak]}>
                      <View style={styles.tableDateCell}>
                        <View style={styles.tableDateContent}>
                          <Text style={[styles.tableDayNum, isPeak && styles.tableDayNumPeak]}>{dayNum}</Text>
                          <View style={styles.tableDateText}>
                            <Text style={styles.tableDayName}>{dayName}</Text>
                            <Text style={styles.tableMonth}>{month}</Text>
                          </View>
                        </View>
                        {isPeak && (
                          <View style={styles.tablePeakBadge}>
                            <Ionicons name="flame" size={10} color="#FF6B35" />
                          </View>
                        )}
                      </View>
                      
                      <View style={styles.tableForecastCell}>
                        <Text style={[styles.tableForecastValue, isPeak && styles.tableForecastValuePeak]}>
                          {formatCurrency(day.advanced_forecast)}
                        </Text>
                      </View>
                      
                      <View style={styles.tableMAPECell}>
                        {dayMAPE !== null && dayMAPE !== undefined ? (
                          <View style={[styles.tableMAPEBadge, { 
                            backgroundColor: mapeColor === '#4CAF50' ? 'rgba(76, 175, 80, 0.1)' :
                                            mapeColor === '#2196F3' ? 'rgba(33, 150, 243, 0.1)' :
                                            mapeColor === '#FF9800' ? 'rgba(255, 152, 0, 0.1)' :
                                            'rgba(244, 67, 54, 0.1)',
                            borderColor: mapeColor 
                          }]}>
                            <Text style={[styles.tableMAPEText, { color: mapeColor }]}>
                              {dayMAPE.toFixed(1)}%
                            </Text>
                          </View>
                        ) : (
                          <Text style={styles.tableMAPENull}>N/A</Text>
                        )}
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
          )}

          {/* Top Peak Days */}
          {topPeakDays.length > 0 && (
            <View style={styles.peakDaysSection}>
              <View style={styles.forecastSectionHeader}>
                <Ionicons name="star" size={20} color="#FF6B35" />
                <Text style={styles.demandPredictionSubheader}>Top Peak Days</Text>
              </View>
              <View style={styles.peakDaysList}>
                {topPeakDays.map((peak, index) => {
                  const forecastDay = forecast[peak.index];
                  if (!forecastDay) return null;
                  const date = new Date(forecastDay.date);
                  const dayName = date.toLocaleDateString('en-US', { weekday: 'short' });
                  const dateStr = date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
                  
                  return (
                    <LinearGradient 
                      key={index} 
                      colors={index === 0 ? ["#FFF5E6", "#FFE5CC"] : ["#FFF9F0", "#FFF5E6"]}
                      style={[styles.peakDayItemNew, index < topPeakDays.length - 1 && { marginBottom: 10 }]}
                    >
                      <View style={[styles.peakDayRankNew, index === 0 && styles.peakDayRankFirst]}>
                        {index === 0 ? (
                          <Ionicons name="trophy" size={20} color="#fff" />
                        ) : (
                          <Text style={styles.peakDayRankTextNew}>#{index + 1}</Text>
                        )}
                      </View>
                    <View style={styles.peakDayInfoNew}>
                      <Text style={styles.peakDayDateNew}>{dayName}, {dateStr}</Text>
                      <Text style={styles.peakDayValueNew}>{formatCurrency(forecastDay.advanced_forecast)}</Text>
                      {forecastDay.mape !== null && forecastDay.mape !== undefined && (
                        <View style={styles.peakDayMAPE}>
                          <Ionicons name="stats-chart" size={12} color="#666" />
                          <Text style={styles.peakDayMAPEText}>
                            MAPE: {forecastDay.mape.toFixed(1)}%
                          </Text>
                        </View>
                      )}
                    </View>
                      {index === 0 && (
                        <Ionicons name="flame" size={24} color="#FF6B35" style={{ marginLeft: 10 }} />
                      )}
                    </LinearGradient>
                  );
                })}
              </View>
            </View>
          )}

          <View style={styles.algorithmInfo}>
            <Ionicons name="information-circle-outline" size={16} color="#999" />
            <Text style={styles.demandPredictionNote}>
              Based on {demandPrediction.historical_days || 0} days of historical data using {bestAlgorithm === 'advanced' ? 'Exponential Smoothing' : 'Moving Average'} algorithm
            </Text>
          </View>
        </View>
      </View>
    );
  };

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#3578C9" />
        <Text style={styles.loadingText}>Loading analytics...</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <LinearGradient colors={["#3FE0E8", "#3578C9"]} style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()} style={{ padding: 6 }}>
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Analytics Dashboard</Text>
        <View style={styles.periodSelector}>
          {['7', '30', '90'].map((period) => (
            <TouchableOpacity
              key={period}
              style={[
                styles.periodButton,
                selectedPeriod === period && styles.periodButtonActive
              ]}
              onPress={() => setSelectedPeriod(period)}
            >
              <Text style={[
                styles.periodButtonText,
                selectedPeriod === period && styles.periodButtonTextActive
              ]}>
                {period}d
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </LinearGradient>

      <ScrollView 
        style={styles.content}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} />
        }
      >
        {renderInventoryAlert()}

        {/* Demand Prediction */}
        {renderDemandPrediction()}

        {/* Key Metrics */}
        <View style={styles.metricsGrid}>
          {renderMetricCard(
            'Total Revenue',
            formatCurrency(analytics?.overall_stats?.total_revenue),
            `${selectedPeriod} days`,
            'cash-outline',
            '#4CAF50'
          )}
          {renderMetricCard(
            'Total Orders',
            formatNumber(analytics?.overall_stats?.total_orders),
            `${selectedPeriod} days`,
            'receipt-outline',
            '#2196F3'
          )}
          {renderMetricCard(
            'Today\'s Revenue',
            formatCurrency(analytics?.overall_stats?.today_revenue),
            'Today',
            'today-outline',
            '#FF9800'
          )}
          {renderMetricCard(
            'Avg Order Value',
            formatCurrency(analytics?.overall_stats?.avg_order_value),
            'Per order',
            'trending-up-outline',
            '#9C27B0'
          )}
        </View>

        {/* Growth Metrics */}
        <View style={styles.growthSection}>
          <Text style={styles.sectionTitle}>Growth Analysis</Text>
          <View style={styles.growthGrid}>
            {renderGrowthCard(
              'Revenue Growth',
              analytics?.growth_metrics?.current_period?.current_revenue || 0,
              analytics?.growth_metrics?.revenue_growth || 0,
              `vs previous ${selectedPeriod} days`,
              'trending-up-outline'
            )}
            {renderGrowthCard(
              'Order Growth',
              analytics?.growth_metrics?.current_period?.current_orders || 0,
              analytics?.growth_metrics?.order_growth || 0,
              `vs previous ${selectedPeriod} days`,
              'receipt-outline',
              false // Not currency, it's order count
            )}
          </View>
        </View>

        {/* Predictions */}
        {renderPredictionCard()}

        {/* Daily Sales Area Chart (30 Days) */}
        {renderDailySalesAreaChart()}

        {/* Top Selling Containers */}
        {renderTopSellingContainers()}

        {/* Most Active Customers */}
        {renderMostActiveCustomers()}

      </ScrollView>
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
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
  },
  periodSelector: {
    flexDirection: 'row',
    marginTop: 10,
    backgroundColor: 'rgba(255,255,255,0.2)',
    borderRadius: 10,
    padding: 5,
  },
  periodButton: {
    paddingHorizontal: 15,
    paddingVertical: 8,
    borderRadius: 8,
    marginHorizontal: 5,
  },
  periodButtonActive: {
    backgroundColor: '#fff',
  },
  periodButtonText: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#fff',
  },
  periodButtonTextActive: {
    color: '#3578C9',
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
  metricsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: 20,
  },
  metricCard: {
    width: '48%', // Two columns
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 15,
    marginBottom: 15,
    elevation: 2,
    shadowColor: '#3578C9',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  metricHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  metricTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#3578C9',
    marginLeft: 8,
  },
  metricValue: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#3578C9',
  },
  metricSubtitle: {
    fontSize: 12,
    color: '#666',
    marginTop: 5,
  },
  growthSection: {
    marginBottom: 20,
  },
  growthGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  growthCard: {
    width: '48%', // Two columns
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 15,
    marginBottom: 15,
    elevation: 2,
    shadowColor: '#3578C9',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  growthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 8,
  },
  growthTitle: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#3578C9',
    marginLeft: 8,
  },
  growthCurrent: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#3578C9',
    marginBottom: 8,
  },
  growthIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  growthText: {
    fontSize: 12,
    marginLeft: 5,
    fontWeight: 'bold',
  },
  growthContext: {
    fontSize: 11,
    color: '#888',
    marginTop: 4,
    textAlign: 'center',
  },
  predictionCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 20,
    marginBottom: 20,
    elevation: 2,
    shadowColor: '#3578C9',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  predictionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  predictionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#3578C9',
    marginLeft: 8,
  },
  predictionValue: {
    fontSize: 36,
    fontWeight: 'bold',
    color: '#FF6B35',
    marginBottom: 5,
  },
  predictionSubtitle: {
    fontSize: 14,
    color: '#666',
    marginBottom: 10,
  },
  predictionTrend: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  predictionTrendText: {
    fontSize: 12,
    marginLeft: 5,
  },
  sectionCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 20,
    marginBottom: 20,
    elevation: 2,
    shadowColor: '#3578C9',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#3578C9',
    marginBottom: 15,
  },
  customerStats: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginBottom: 20,
  },
  customerStat: {
    alignItems: 'center',
  },
  customerStatValue: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#3578C9',
  },
  customerStatLabel: {
    fontSize: 12,
    color: '#666',
    marginTop: 5,
  },
  productItem: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  productRank: {
    width: 30,
    alignItems: 'center',
  },
  rankText: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#3578C9',
  },
  productInfo: {
    flex: 1,
    marginLeft: 10,
  },
  productName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#3578C9',
  },
  productStats: {
    fontSize: 14,
    color: '#666',
    marginTop: 2,
  },
  inventoryStats: {
    flexDirection: 'row',
    justifyContent: 'space-around',
  },
  inventoryStat: {
    alignItems: 'center',
  },
  inventoryStatValue: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#3578C9',
  },
  inventoryStatLabel: {
    fontSize: 12,
    color: '#666',
    marginTop: 5,
  },
  alertCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFF3CD',
    borderRadius: 12,
    padding: 15,
    marginBottom: 20,
    elevation: 2,
    shadowColor: '#FFEEBA',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  alertContent: {
    marginLeft: 10,
  },
  alertTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#856404',
    marginBottom: 2,
  },
  alertText: {
    fontSize: 14,
    color: '#856404',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#f4f7fb',
  },
  loadingText: {
    marginTop: 10,
    fontSize: 16,
    color: '#3578C9',
  },
  chartContainer: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'flex-end',
    height: 100,
    marginTop: 10,
  },
  chartBar: {
    alignItems: 'center',
    justifyContent: 'flex-end',
    width: 40,
  },
  bar: {
    width: '100%',
    backgroundColor: '#3578C9',
    borderRadius: 5,
    marginTop: 5,
  },
  barLabel: {
    fontSize: 10,
    color: '#666',
    marginTop: 5,
  },
  barValue: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#3578C9',
  },
  // Demand Prediction Styles - Enhanced
  demandPredictionCard: {
    backgroundColor: '#fff',
    borderRadius: 16,
    marginBottom: 20,
    overflow: 'hidden',
    elevation: 4,
    shadowColor: '#3578C9',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
  },
  demandPredictionGradientHeader: {
    paddingTop: 20,
    paddingBottom: 20,
    paddingHorizontal: 20,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
  },
  demandPredictionHeaderContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  demandPredictionIconContainer: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255,255,255,0.25)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  demandPredictionTitleWrapper: {
    flex: 1,
  },
  demandPredictionTitleWhite: {
    fontSize: 22,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 4,
  },
  demandPredictionSubtitleWhite: {
    fontSize: 13,
    color: 'rgba(255,255,255,0.9)',
    fontWeight: '500',
  },
  mapeBadgeNew: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 20,
    alignItems: 'center',
    minWidth: 80,
  },
  mapeLabelWhite: {
    fontSize: 11,
    fontWeight: '600',
    color: 'rgba(255,255,255,0.8)',
    marginBottom: 2,
  },
  mapeValueWhite: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#fff',
    marginBottom: 4,
  },
  mapeStatusDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  mapeStatusBar: {
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.2)',
  },
  mapeStatusText: {
    fontSize: 12,
    color: 'rgba(255,255,255,0.95)',
    fontWeight: '600',
    textAlign: 'center',
  },
  demandPredictionContent: {
    padding: 20,
  },
  demandPredictionSummary: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 24,
  },
  summaryCard: {
    flex: 1,
    padding: 16,
    borderRadius: 14,
    alignItems: 'center',
    marginHorizontal: 4,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  summaryCardValue: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#222',
    marginTop: 8,
    marginBottom: 4,
  },
  summaryCardLabel: {
    fontSize: 11,
    color: '#666',
    textAlign: 'center',
    fontWeight: '500',
  },
  forecastSection: {
    marginBottom: 24,
  },
  peakDaysSection: {
    marginBottom: 20,
  },
  forecastSectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  demandPredictionSubheader: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#3578C9',
    marginLeft: 8,
  },
  forecastList: {
    marginBottom: 0,
  },
  forecastItemNew: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 16,
    backgroundColor: '#F8F9FA',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#E0E0E0',
  },
  forecastItemPeakNew: {
    backgroundColor: '#FFF5E6',
    borderColor: '#FF6B35',
    borderWidth: 2,
  },
  forecastDateNew: {
    flexDirection: 'row',
    alignItems: 'center',
    flex: 1,
  },
  forecastDateInfo: {
    flex: 1,
  },
  forecastDayCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#E3F2FD',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  forecastDayNameNew: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#2196F3',
  },
  forecastDayNumNew: {
    fontSize: 15,
    fontWeight: '600',
    color: '#222',
    marginBottom: 4,
  },
  peakTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFE5CC',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
    alignSelf: 'flex-start',
  },
  peakTagText: {
    fontSize: 10,
    fontWeight: 'bold',
    color: '#FF6B35',
    marginLeft: 4,
  },
  mapeTag: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F5F5F5',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    alignSelf: 'flex-start',
    marginTop: 4,
  },
  mapeTagText: {
    fontSize: 9,
    fontWeight: '600',
    marginLeft: 4,
  },
  forecastValueNew: {
    alignItems: 'flex-end',
    flex: 1,
    marginLeft: 12,
  },
  forecastAmountNew: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#222',
    marginBottom: 6,
  },
  forecastAmountPeakNew: {
    color: '#FF6B35',
    fontSize: 18,
  },
  forecastBar: {
    height: 4,
    backgroundColor: '#E0E0E0',
    borderRadius: 2,
  },
  forecastBarPeak: {
    backgroundColor: '#FF6B35',
  },
  peakDaysList: {
    marginBottom: 0,
  },
  peakDayItemNew: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: '#FFE5CC',
    elevation: 2,
    shadowColor: '#FF6B35',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  peakDayRankNew: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FF6B35',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
  },
  peakDayRankFirst: {
    backgroundColor: '#FF9800',
    width: 50,
    height: 50,
    borderRadius: 25,
  },
  peakDayRankTextNew: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#fff',
  },
  peakDayInfoNew: {
    flex: 1,
  },
  peakDayDateNew: {
    fontSize: 15,
    fontWeight: '600',
    color: '#222',
    marginBottom: 4,
  },
  peakDayValueNew: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#FF6B35',
    marginBottom: 4,
  },
  peakDayMAPE: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  peakDayMAPEText: {
    fontSize: 11,
    color: '#666',
    marginLeft: 4,
    fontWeight: '500',
  },
  fullForecastSection: {
    marginBottom: 24,
  },
  forecastTableHeader: {
    flexDirection: 'row',
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: '#F5F5F5',
    borderTopLeftRadius: 12,
    borderTopRightRadius: 12,
    borderBottomWidth: 2,
    borderBottomColor: '#E0E0E0',
  },
  tableHeaderText: {
    fontSize: 12,
    fontWeight: 'bold',
    color: '#666',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  fullForecastList: {
    maxHeight: 500,
    backgroundColor: '#fff',
    borderBottomLeftRadius: 12,
    borderBottomRightRadius: 12,
    overflow: 'hidden',
  },
  forecastTableRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F0F0',
    backgroundColor: '#fff',
  },
  forecastTableRowPeak: {
    backgroundColor: '#FFF5E6',
    borderLeftWidth: 3,
    borderLeftColor: '#FF6B35',
  },
  tableDateCell: {
    flex: 2,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  tableDateContent: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  tableDayNum: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#2196F3',
    width: 28,
    textAlign: 'center',
  },
  tableDayNumPeak: {
    color: '#FF6B35',
  },
  tableDateText: {
    marginLeft: 8,
  },
  tableDayName: {
    fontSize: 13,
    fontWeight: '600',
    color: '#222',
  },
  tableMonth: {
    fontSize: 11,
    color: '#666',
    marginTop: 1,
  },
  tablePeakBadge: {
    marginLeft: 8,
  },
  tableForecastCell: {
    flex: 2,
    alignItems: 'flex-end',
    paddingRight: 8,
  },
  tableForecastValue: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#222',
  },
  tableForecastValuePeak: {
    color: '#FF6B35',
    fontSize: 15,
  },
  tableMAPECell: {
    flex: 1,
    alignItems: 'flex-end',
  },
  tableMAPEBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    borderWidth: 1,
    minWidth: 50,
    alignItems: 'center',
  },
  tableMAPEText: {
    fontSize: 11,
    fontWeight: 'bold',
  },
  tableMAPENull: {
    fontSize: 11,
    color: '#999',
    fontStyle: 'italic',
  },
  dataWarning: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    backgroundColor: '#FFF3E0',
    paddingHorizontal: 16,
    paddingVertical: 16,
    borderRadius: 12,
    marginTop: 8,
    borderLeftWidth: 4,
    borderLeftColor: '#FF9800',
  },
  dataWarningTitle: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#E65100',
    marginBottom: 6,
  },
  dataWarningText: {
    fontSize: 13,
    color: '#E65100',
    lineHeight: 20,
    fontWeight: '500',
  },
  algorithmInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
    marginTop: 8,
  },
  demandPredictionNote: {
    fontSize: 11,
    color: '#999',
    fontStyle: 'italic',
    marginLeft: 6,
    textAlign: 'center',
  },
  areaChartContainer: {
    alignItems: 'center',
    marginTop: 10,
    marginBottom: 15,
    backgroundColor: '#FAFAFA',
    borderRadius: 12,
    padding: 10,
  },
  chartSummary: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingTop: 15,
    borderTopWidth: 1,
    borderTopColor: '#F0F0F0',
    marginTop: 10,
  },
  summaryItem: {
    alignItems: 'center',
    flex: 1,
  },
  summaryLabel: {
    fontSize: 11,
    color: '#666',
    marginBottom: 4,
    fontWeight: '500',
  },
  summaryValue: {
    fontSize: 14,
    fontWeight: 'bold',
    color: '#3578C9',
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  listContainer: {
    marginTop: 8,
  },
  listItem: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  rankBadge: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#3578C9',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 12,
  },
  rankBadgeGold: {
    backgroundColor: '#FFB300',
  },
  rankText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: 'bold',
  },
  listItemContent: {
    flex: 1,
  },
  listItemTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#222',
    marginBottom: 4,
  },
  listItemSubtitle: {
    fontSize: 12,
    color: '#666',
    marginBottom: 8,
  },
  listItemStats: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  statItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  statText: {
    fontSize: 12,
    color: '#666',
    fontWeight: '500',
  },
}); 