import React, { useState } from 'react';
import { View, Text, Image, StyleSheet, ScrollView, TouchableOpacity, Dimensions, Modal, Pressable } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { NavigationContainer } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import Login from './DistributorLogin/Login';
import ConsumerLogin from './Consumer/ConsumerLogin';
import ConsumerSignUp from './Consumer/ConsumerSignUp';
import ConsumerDB from './Consumer/ConsumerDB';
import DistributorDB from './DistributorLogin/DistributorDB';
import DistributorDrawerNavigator from './DistributorLogin/DistributorDrawerNavigator';
import DistributorLoginScreen from './DistributorLogin/DistributorLoginScreen';
import AboutUsScreen from './Consumer/AboutUsScreen';
import ContactUsScreen from './Consumer/ContactUsScreen';
import ServicesScreen from './Consumer/ServicesScreen';
import ShopDetailScreen from './Consumer/ShopDetailScreen';
import CartCheckoutScreen from './Consumer/CartCheckoutScreen';
import ProfileScreen from './Consumer/ProfileScreen';
import MyPurchasesScreen from './Consumer/MyPurchasesScreen';
import AddressManagementScreen from './Consumer/AddressManagementScreen';
import NotificationScreen from './Consumer/NotificationScreen';
import DistributorNotificationScreen from './DistributorLogin/DistributorNotificationScreen';
import CustomerOrdersScreen from './DistributorLogin/CustomerOrdersScreen';
import SettingsScreen from './DistributorLogin/SettingsScreen';
import CertificatesScreen from './DistributorLogin/CertificatesScreen';
import DeliveryScreen from './DistributorLogin/DeliveryScreen';
import OrdersScreen from './DistributorLogin/OrdersScreen';
import InventoryScreen from './DistributorLogin/InventoryScreen';
import MessagesScreen from './DistributorLogin/MessagesScreen';
import AnalyticsScreen from './DistributorLogin/AnalyticsScreen';
import CustomerScreen from './DistributorLogin/CustomerScreen';
import CartScreen from './Consumer/CartScreen';
import OrderConfirmationScreen from './Consumer/OrderConfirmationScreen';
import TrackOrderScreen from './Consumer/TrackOrderScreen';
import ScheduledOrdersScreen from './Consumer/ScheduledOrdersScreen';
import HelpSupportScreen from './Consumer/HelpSupportScreen';
import FeedbackScreen from './Consumer/FeedbackScreen';
import PaymentsScreen from './DistributorLogin/PaymentsScreen';
import DeliveryRiderScreen from './DistributorLogin/DeliveryRiderScreen';
import TextScreen from './DistributorLogin/TextScreen';
import { CartProvider } from './Consumer/CartContext';
import OnsiteOrderingScreen from './DistributorLogin/OnsiteOrderingScreen';

const NAV_ITEMS = [
  { label: 'Home', onPress: () => alert('Home clicked!') },
  { label: 'Services', onPress: () => alert('Services clicked!') },
  { label: 'About Us', onPress: () => alert('About Us clicked!') },
  { label: 'Contact Us', onPress: () => alert('Contact Us clicked!') },
  { label: 'Sign in', onPress: () => alert('Sign in clicked!') },
];

const Stack = createStackNavigator();

function HomeScreen({ navigation }) {
  const { width } = Dimensions.get('window');
  const CARD_MAX_WIDTH = width > 500 ? 500 : width - 32;
  const [showDistributorModal, setShowDistributorModal] = useState(false);
  
  return (
    <View style={styles.appBg}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <NavBar navigation={navigation} />
        <View style={styles.logoGradientContainer}>
          <LinearGradient
            colors={["#fff", "#fff0"]}
            style={styles.logoGradient}
            start={{ x: 0.5, y: 0 }}
            end={{ x: 0.5, y: 1 }}
          >
            <View style={styles.logoContainer}>
              <Image source={require('./assets/Icon1.png')} style={styles.logo} resizeMode="contain" />
            </View>
          </LinearGradient>
        </View>
        <View style={[styles.sectionBlue, { maxWidth: CARD_MAX_WIDTH }]}> 
          <Text style={styles.title}>What is PureFlow?</Text>
          <Text style={styles.description}>
            Tuy PureFlow is an innovative digital platform designed for efficient and hassle-free purified water distribution. Whether you're a consumer looking for a seamless ordering experience or a distributor managing deliveries, PureFlow optimizes every step. With AI-powered analytics, real-time tracking, and smart inventory management, we ensure clean water reaches you when you need it, without the wait.
          </Text>
        </View>
        <Text style={styles.sectionTitle}>Why use PureFlow?</Text>
        <View style={[styles.featuresContainer, { maxWidth: CARD_MAX_WIDTH }]}> 
          <FeatureItem icon={"\uD83D\uDCF1"} title="Convenience at Your Fingertips" desc="Order purified water anytime, anywhere with just a few taps—no more hassle of calling or visiting stores." />
          <FeatureItem icon={"\uD83D\uDE97"} title="Fast & Reliable Delivery" desc="We connect you with trusted water distributors in your area for quick and efficient delivery." />
          <FeatureItem icon={"\uD83D\uDCBC"} title="Find the Best Shops Near You" desc="Compare top-rated water shops based on reviews, delivery time, and pricing." />
          <FeatureItem icon={"\u23F1\uFE0F"} title="Real-Time Order Tracking" desc="Stay updated on your order status and track your delivery in real-time." />
          <FeatureItem icon={"\uD83D\uDD0D"} title="No Hidden Fees" desc="Enjoy transparent pricing with no extra charges—pay only for what you order." />
          <FeatureItem icon={"\uD83D\uDC4D"} title="Sustainable & Trusted" desc="We partner with verified distributors to ensure you get quality drinking water while supporting local businesses." />
        </View>
        <View style={{ height: 30 }} />
        {/* Distributor Section */}
        <View style={[styles.distributorSection, { maxWidth: CARD_MAX_WIDTH }]}> 
          <Text style={styles.distributorTitle}>Join us as a Distributor</Text>
          <Text style={styles.distributorSubtitle}>Expand Your Business with PureFlow!</Text>
          <Text style={styles.distributorDesc}>
            Become a part of Tuy PureFlow and grow your water distribution business with our smart platform. Get access to a large customer base, automated order management, and real-time analytics.
          </Text>
          {/* Why Partner with Us */}
          <Text style={styles.distributorSectionTitle}>Why Partner with Us?</Text>
          <View style={styles.distributorFeaturesRow}>
            <DistributorFeature icon={"\u270C\uFE0F"} title="Increase Your Sales" desc="Reach more customers looking for purified water." />
            <DistributorFeature icon={"\uD83D\uDCBC"} title="Efficient Order Management" desc="Process and track orders with ease." />
          </View>
          <View style={styles.distributorFeaturesRow}>
            <DistributorFeature icon={"\u2699\uFE0F"} title="Optimized Delivery Routes" desc="Reduce costs with AI-powered delivery optimization." />
            <DistributorFeature icon={"\uD83D\uDCB0"} title="Real-Time Insights" desc="Monitor sales, inventory, and customer trends." />
          </View>
          {/* How It Works */}
          <Text style={styles.distributorSectionTitle}>How It Works?</Text>
          <View style={styles.distributorFeaturesRow}>
            <DistributorFeature icon={"\u270D\uFE0F"} title="Sign Up" desc="Register your business and submit verification documents." />
            <DistributorFeature icon={"\u2705"} title="Get Approved" desc="Process and track orders with ease." />
          </View>
          <View style={styles.distributorFeaturesRow}>
            <DistributorFeature icon={"\uD83D\uDCB3"} title="Start Selling" desc="List your products, set delivery options, and receive orders." />
          </View>
          <View style={{ justifyContent: 'center', marginTop: 18 }}>
            <TouchableOpacity 
              style={styles.joinDistributorButton} 
              onPress={() => setShowDistributorModal(true)}
            >
              <Text style={styles.joinDistributorButtonText}>Join as Distributor</Text>
            </TouchableOpacity>
          </View>
        </View>
        
        {/* Distributor Options Modal */}
        <Modal
          visible={showDistributorModal}
          transparent={true}
          animationType="fade"
          onRequestClose={() => setShowDistributorModal(false)}
        >
          <Pressable 
            style={styles.modalOverlay}
            onPress={() => setShowDistributorModal(false)}
          >
            <Pressable style={styles.modalContent} onPress={(e) => e.stopPropagation()}>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Join as Distributor</Text>
                <TouchableOpacity 
                  onPress={() => setShowDistributorModal(false)}
                  style={styles.modalCloseButton}
                >
                  <Text style={styles.modalCloseText}>✕</Text>
                </TouchableOpacity>
              </View>
              
              <Text style={styles.modalSubtitle}>Choose an option to continue</Text>
              
              <View style={styles.modalButtonsContainer}>
                <TouchableOpacity 
                  style={[styles.modalOptionButton, styles.signUpButton]}
                  onPress={() => {
                    setShowDistributorModal(false);
                    navigation.navigate('DistributorSignup');
                  }}
                >
                  <Text style={styles.modalOptionButtonText}>Sign Up</Text>
                  <Text style={styles.modalOptionSubtext}>Create a new distributor account</Text>
                </TouchableOpacity>
                
                <TouchableOpacity 
                  style={[styles.modalOptionButton, styles.loginButton]}
                  onPress={() => {
                    setShowDistributorModal(false);
                    navigation.navigate('DistributorLoginScreen');
                  }}
                >
                  <Text style={styles.modalOptionButtonText}>Login</Text>
                  <Text style={styles.modalOptionSubtext}>Access your existing account</Text>
                </TouchableOpacity>
              </View>
            </Pressable>
          </Pressable>
        </Modal>
      </ScrollView>
    </View>
  );
}

function NavBar({ navigation }) {
  return (
    <View style={styles.navBarWrapper}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.navBar}>
        {NAV_ITEMS.slice(0, 4).map((item, idx) => (
          <TouchableOpacity key={item.label} onPress={item.onPress} style={styles.navItemTouchable}>
            <Text style={[styles.navItem, idx === 0 && styles.navItemActive]}>{item.label}</Text>
          </TouchableOpacity>
        ))}
        <View style={{ flex: 1 }} />
        <TouchableOpacity onPress={() => navigation.navigate('ConsumerLogin')} style={styles.navSignInTouchable}>
          <Text style={styles.navSignIn}>{NAV_ITEMS[4].label}</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

export default function App() {
  const [user, setUser] = useState(null);
  
  // Debug logging for user state
  console.log('App.js global user state:', user);
  
  return (
    <CartProvider userId={user ? user.consumer_id : null}>
      <NavigationContainer>
        {/* Use a Stack navigator instead of Drawer to avoid Drawer/gesture/reanimated issues in Expo Go */}
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          {/* Launch the public marketing Home first */}
          <Stack.Screen name="Home" component={HomeScreen} />
          {/* Distributor app entry points */}
          <Stack.Screen name="DistributorMain" component={DistributorDrawerNavigator} />
          {/* Distributor auth screens */}
          <Stack.Screen name="DistributorLoginScreen" component={DistributorLoginScreen} />
          <Stack.Screen name="DistributorSignup" component={Login} />
          {/* Distributor feature stack */}
          <Stack.Screen name="DistributorDB" component={DistributorDB} />
          <Stack.Screen name="DistributorNotification" component={DistributorNotificationScreen} />
          <Stack.Screen name="Orders" component={OrdersScreen} />
          <Stack.Screen name="Inventory" component={InventoryScreen} />
          <Stack.Screen name="Messages" component={MessagesScreen} />
          <Stack.Screen name="Text" component={TextScreen} />
          <Stack.Screen name="Analytics" component={AnalyticsScreen} />
          <Stack.Screen name="Customers" component={CustomerScreen} />
          <Stack.Screen name="CustomerOrders" component={CustomerOrdersScreen} />
          <Stack.Screen name="Settings" component={SettingsScreen} />
          <Stack.Screen name="Certificates" component={CertificatesScreen} />
          <Stack.Screen name="Delivery" component={DeliveryScreen} />
          <Stack.Screen name="DeliveryRider" component={DeliveryRiderScreen} />
          {/* Feature screens */}
          <Stack.Screen name="OnsiteOrdering" component={OnsiteOrderingScreen} />
          {/* Consumer app stack */}
          <Stack.Screen name="ConsumerLogin">
            {props => <ConsumerLogin {...props} setUser={setUser} />}
          </Stack.Screen>
          <Stack.Screen name="ConsumerSignUp" component={ConsumerSignUp} />
          <Stack.Screen name="ConsumerDB">
            {props => <ConsumerDB {...props} user={user} />}
          </Stack.Screen>
          <Stack.Screen name="AboutUs" component={AboutUsScreen} />
          <Stack.Screen name="ContactUs" component={ContactUsScreen} />
          <Stack.Screen name="Services" component={ServicesScreen} />
          <Stack.Screen name="ShopDetail" component={ShopDetailScreen} />
          <Stack.Screen name="Cart" component={CartScreen} />
          <Stack.Screen name="CartCheckout" component={CartCheckoutScreen} />
          <Stack.Screen name="OrderConfirmation" component={OrderConfirmationScreen} />
          <Stack.Screen name="Profile" component={ProfileScreen} />
          <Stack.Screen name="MyPurchases" component={MyPurchasesScreen} />
          <Stack.Screen name="AddressManagement" component={AddressManagementScreen} />
          <Stack.Screen name="Notification" component={NotificationScreen} />
          <Stack.Screen name="TrackOrder" component={TrackOrderScreen} />
          <Stack.Screen name="ScheduledOrders" component={ScheduledOrdersScreen} />
          <Stack.Screen name="HelpSupport" component={HelpSupportScreen} />
          <Stack.Screen name="Feedback" component={FeedbackScreen} />
          <Stack.Screen name="Payments" component={PaymentsScreen} />
        </Stack.Navigator>
      </NavigationContainer>
    </CartProvider>
  );
}

function FeatureItem({ icon, title, desc }) {
  return (
    <View style={styles.featureCard}>
      <View style={styles.featureIconWrap}>
        <Text style={styles.featureIcon}>{icon}</Text>
      </View>
      <View style={styles.featureTextContainer}>
        <Text style={styles.featureTitle}>{title}</Text>
        <Text style={styles.featureDesc}>{desc}</Text>
      </View>
    </View>
  );
}

function DistributorFeature({ icon, title, desc }) {
  return (
    <View style={styles.distributorFeatureCard}>
      <View style={styles.distributorFeatureIconWrap}>
        <Text style={styles.distributorFeatureIcon}>{icon}</Text>
      </View>
      <View style={styles.distributorFeatureTextContainer}>
        <Text style={styles.distributorFeatureTitle}>{title}</Text>
        <Text style={styles.distributorFeatureDesc}>{desc}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  appBg: {
    flex: 1,
    backgroundColor: '#EAF6FB',
  },
  navBarWrapper: {
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 2,
    marginBottom: 18,
    width: '100%',
  },
  navBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 16,
    paddingHorizontal: 10,
    minWidth: '100%',
  },
  navItemTouchable: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    marginRight: 2,
  },
  navItem: {
    fontSize: 18,
    color: '#888',
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  navItemActive: {
    color: '#3578C9',
    fontWeight: 'bold',
    textDecorationLine: 'underline',
  },
  navSignInTouchable: {
    marginLeft: 16,
    backgroundColor: '#3578C9',
    borderRadius: 20,
    paddingHorizontal: 22,
    paddingVertical: 8,
    justifyContent: 'center',
    alignItems: 'center',
    elevation: 2,
    minHeight: 36,
  },
  navSignIn: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 17,
    letterSpacing: 0.2,
  },
  container: {
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 24,
    backgroundColor: 'transparent',
  },
  logoGradientContainer: {
    width: '100%',
    alignItems: 'center',
    marginBottom: 18,
    marginTop: 8,
  },
  logoGradient: {
    width: '100%',
    alignItems: 'center',
    borderRadius: 20,
    paddingTop: 18,
    paddingBottom: 18,
  },
  logoContainer: {
    alignItems: 'center',
  },
  logo: {
    width: 140,
    height: 70,
  },
  sectionBlue: {
    backgroundColor: '#3578C9',
    borderRadius: 18,
    padding: 20,
    marginBottom: 32,
    width: '100%',
    alignSelf: 'center',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
  },
  title: {
    color: '#fff',
    fontSize: 22,
    fontWeight: 'bold',
    marginBottom: 10,
    letterSpacing: 0.2,
  },
  description: {
    color: '#fff',
    fontSize: 15,
    lineHeight: 22,
    letterSpacing: 0.1,
  },
  sectionTitle: {
    fontSize: 21,
    fontWeight: 'bold',
    marginBottom: 18,
    marginTop: 6,
    alignSelf: 'center',
    letterSpacing: 0.2,
  },
  featuresContainer: {
    width: '100%',
    alignSelf: 'center',
  },
  featureCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 14,
    paddingVertical: 16,
    paddingHorizontal: 14,
    marginBottom: 16,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.07,
    shadowRadius: 4,
  },
  featureIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#F0F4FA',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 14,
  },
  featureIcon: {
    fontSize: 24,
  },
  featureTextContainer: {
    flex: 1,
  },
  featureTitle: {
    fontSize: 16.5,
    fontWeight: '700',
    marginBottom: 2,
    color: '#3578C9',
    letterSpacing: 0.1,
  },
  featureDesc: {
    fontSize: 14.5,
    color: '#333',
    letterSpacing: 0.05,
  },
  distributorSection: {
    backgroundColor: '#fff',
    borderRadius: 18,
    padding: 22,
    marginTop: 10,
    marginBottom: 30,
    width: '100%',
    alignSelf: 'center',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 4,
  },
  distributorTitle: {
    fontSize: 22,
    fontWeight: 'bold',
    marginBottom: 8,
    color: '#222',
    letterSpacing: 0.2,
    textAlign: 'left',
  },
  distributorSubtitle: {
    fontSize: 18,
    fontWeight: '600',
    marginBottom: 6,
    color: '#3578C9',
    letterSpacing: 0.1,
    textAlign: 'left',
  },
  distributorDesc: {
    fontSize: 15,
    color: '#444',
    marginBottom: 18,
    lineHeight: 21,
    textAlign: 'left',
  },
  distributorSectionTitle: {
    fontSize: 17,
    fontWeight: 'bold',
    marginTop: 10,
    marginBottom: 10,
    color: '#222',
    letterSpacing: 0.1,
    textAlign: 'left',
  },
  distributorFeaturesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  distributorFeatureCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F7FAFD',
    borderRadius: 12,
    paddingVertical: 12,
    paddingHorizontal: 10,
    marginHorizontal: 4,
    marginBottom: 4,
    elevation: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 2,
  },
  distributorFeatureIconWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#E3F6FB',
    alignItems: 'center',
    justifyContent: 'center',
    marginRight: 10,
  },
  distributorFeatureIcon: {
    fontSize: 20,
  },
  distributorFeatureTextContainer: {
    flex: 1,
  },
  distributorFeatureTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    color: '#3578C9',
    marginBottom: 1,
  },
  distributorFeatureDesc: {
    fontSize: 13.5,
    color: '#555',
  },
  continueButton: {
    marginTop: 18,
    backgroundColor: '#3FE0E8',
    borderRadius: 22,
    alignSelf: 'center',
    paddingVertical: 12,
    paddingHorizontal: 38,
    elevation: 2,
    minHeight: 48,
    justifyContent: 'center',
    alignItems: 'center',
  },
  continueButtonText: {
    color: '#fff',
    fontSize: 17,
    fontWeight: 'bold',
    letterSpacing: 0.2,
  },
  joinDistributorButton: {
    marginTop: 18,
    backgroundColor: '#3578C9',
    borderRadius: 22,
    alignSelf: 'center',
    paddingVertical: 16,
    paddingHorizontal: 48,
    elevation: 3,
    shadowColor: '#3578C9',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.3,
    shadowRadius: 8,
    minHeight: 56,
    justifyContent: 'center',
    alignItems: 'center',
    width: '100%',
    maxWidth: 300,
  },
  joinDistributorButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
    letterSpacing: 0.3,
  },
  // Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  modalContent: {
    backgroundColor: '#fff',
    borderRadius: 24,
    padding: 24,
    width: '100%',
    maxWidth: 400,
    elevation: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 12,
  },
  modalTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#3578C9',
    letterSpacing: 0.2,
  },
  modalCloseButton: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#f0f0f0',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalCloseText: {
    fontSize: 18,
    color: '#666',
    fontWeight: 'bold',
  },
  modalSubtitle: {
    fontSize: 15,
    color: '#888',
    marginBottom: 24,
    textAlign: 'center',
  },
  modalButtonsContainer: {
    gap: 16,
  },
  modalOptionButton: {
    borderRadius: 16,
    paddingVertical: 20,
    paddingHorizontal: 24,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signUpButton: {
    backgroundColor: '#3FE0E8',
  },
  loginButton: {
    backgroundColor: '#3578C9',
  },
  modalOptionButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
    letterSpacing: 0.2,
    marginBottom: 4,
  },
  modalOptionSubtext: {
    color: 'rgba(255, 255, 255, 0.9)',
    fontSize: 13,
    textAlign: 'center',
    marginTop: 2,
  },
});

