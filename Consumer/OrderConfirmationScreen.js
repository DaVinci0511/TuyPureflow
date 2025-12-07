import React, { useState, useEffect } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Modal, ActivityIndicator, Alert } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { API_BASE_URL } from '../config/api';

export default function OrderConfirmationScreen({ route }) {
  const navigation = useNavigation();
  const { orderData, orderId } = route.params || {};
  
  // Mock data if not provided
  const orderInfo = orderData || {
    orderNumber: `20250928-${Date.now()}`,
    orderDate: new Date().toLocaleDateString('en-US', { 
      year: 'numeric', 
      month: 'long', 
      day: 'numeric' 
    }),
    paymentMethod: 'Cash on Delivery',
    shippingAddress: 'Your Selected Address',
    items: [
      { name: 'Water Container 5L', price: 150.00, quantity: 1 },
      { name: 'Water Container 10L', price: 250.00, quantity: 2 }
    ],
    courier: 'PureFlow Delivery',
    estimatedDelivery: 'Within 24 hours'
  };

  const totalAmount = orderInfo.items.reduce((sum, item) => sum + (item.price * item.quantity), 0);

  // Rating modal state
  const [ratingModalVisible, setRatingModalVisible] = useState(false);
  const [currentRatingIndex, setCurrentRatingIndex] = useState(0);
  const [selectedRating, setSelectedRating] = useState(0);
  const [submittingRating, setSubmittingRating] = useState(false);
  const [ratedShops, setRatedShops] = useState([]);

  // Get unique shops from orders
  const shopsToRate = orderInfo.orders ? 
    orderInfo.orders.filter((order, index, self) => 
      index === self.findIndex(o => o.shop_id === order.shop_id)
    ) : [];

  // Show rating modal when screen loads if there are shops to rate
  useEffect(() => {
    if (shopsToRate.length > 0 && orderInfo.consumer_id) {
      setRatingModalVisible(true);
      setCurrentRatingIndex(0);
      setSelectedRating(0);
    }
  }, []);

  const handleStarPress = (rating) => {
    setSelectedRating(rating);
  };

  const handleSubmitRating = async () => {
    if (selectedRating === 0) {
      Alert.alert('Please Rate', 'Please select a rating before submitting.');
      return;
    }

    const currentShop = shopsToRate[currentRatingIndex];
    if (!currentShop || !orderInfo.consumer_id) return;

    setSubmittingRating(true);
    try {
      const response = await fetch(`${API_BASE_URL}/submit_rating.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          shop_id: currentShop.shop_id,
          consumer_id: orderInfo.consumer_id,
          order_id: currentShop.order_id,
          rating: selectedRating
        })
      });

      const result = await response.json();
      if (result.success) {
        setRatedShops([...ratedShops, currentShop.shop_id]);
        
        // Move to next shop or close modal
        if (currentRatingIndex < shopsToRate.length - 1) {
          setCurrentRatingIndex(currentRatingIndex + 1);
          setSelectedRating(0);
        } else {
          setRatingModalVisible(false);
          Alert.alert('Thank You!', 'Your ratings have been submitted successfully.');
        }
      } else {
        Alert.alert('Error', result.error || 'Failed to submit rating. Please try again.');
      }
    } catch (error) {
      console.error('Error submitting rating:', error);
      Alert.alert('Error', 'Network error. Please try again.');
    } finally {
      setSubmittingRating(false);
    }
  };

  const handleSkipRating = () => {
    const currentShop = shopsToRate[currentRatingIndex];
    if (currentShop) {
      setRatedShops([...ratedShops, currentShop.shop_id]);
    }
    
    // Move to next shop or close modal
    if (currentRatingIndex < shopsToRate.length - 1) {
      setCurrentRatingIndex(currentRatingIndex + 1);
      setSelectedRating(0);
    } else {
      setRatingModalVisible(false);
    }
  };

  const currentShop = shopsToRate[currentRatingIndex] || null;

  return (
    <View style={styles.container}>
      {/* Rating Modal */}
      <Modal
        visible={ratingModalVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={handleSkipRating}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.ratingModal}>
            <Text style={styles.ratingModalTitle}>Rate Your Experience</Text>
            {currentShop && (
              <>
                <Text style={styles.ratingModalSubtitle}>
                  How was your experience with {currentShop.shop_name || 'this shop'}?
                </Text>
                <Text style={styles.ratingModalHint}>
                  ({currentRatingIndex + 1} of {shopsToRate.length})
                </Text>
                
                {/* Star Rating */}
                <View style={styles.starContainer}>
                  {[1, 2, 3, 4, 5].map((star) => (
                    <TouchableOpacity
                      key={star}
                      onPress={() => handleStarPress(star)}
                      style={styles.starButton}
                    >
                      <Ionicons
                        name={star <= selectedRating ? "star" : "star-outline"}
                        size={50}
                        color={star <= selectedRating ? "#FFD700" : "#ccc"}
                      />
                    </TouchableOpacity>
                  ))}
                </View>

                {/* Rating Labels */}
                {selectedRating > 0 && (
                  <Text style={styles.ratingLabel}>
                    {selectedRating === 1 && "Poor"}
                    {selectedRating === 2 && "Fair"}
                    {selectedRating === 3 && "Good"}
                    {selectedRating === 4 && "Very Good"}
                    {selectedRating === 5 && "Excellent"}
                  </Text>
                )}

                {/* Action Buttons */}
                <View style={styles.ratingButtonContainer}>
                  <TouchableOpacity
                    style={[styles.ratingButton, styles.skipButton]}
                    onPress={handleSkipRating}
                    disabled={submittingRating}
                  >
                    <Text style={styles.skipButtonText}>Skip</Text>
                  </TouchableOpacity>
                  
                  <TouchableOpacity
                    style={[styles.ratingButton, styles.submitButton, selectedRating === 0 && styles.submitButtonDisabled]}
                    onPress={handleSubmitRating}
                    disabled={submittingRating || selectedRating === 0}
                  >
                    {submittingRating ? (
                      <ActivityIndicator color="#fff" />
                    ) : (
                      <Text style={styles.submitButtonText}>Submit</Text>
                    )}
                  </TouchableOpacity>
                </View>
              </>
            )}
          </View>
        </View>
      </Modal>

      <ScrollView style={styles.scrollView}>
        {/* Header Section */}
        <View style={styles.headerSection}>
          <View style={styles.successIcon}>
            <Ionicons name="checkmark" size={40} color="#fff" />
          </View>
          <Text style={styles.mainTitle}>Your Order Has Been Placed!</Text>
          <Text style={styles.thankYouText}>Thank you for choosing PureFlow!</Text>
          <Text style={styles.processingText}>
            Your order is now being processed. You will receive updates once your items are shipped.
          </Text>
        </View>

        {/* Order Summary Section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Order Summary</Text>
          </View>
          <View style={styles.sectionContent}>
            <View style={styles.infoRow}>
              <Text style={styles.label}>Order Number:</Text>
              <Text style={styles.value}>{orderInfo.orderNumber}</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.label}>Order Date:</Text>
              <Text style={styles.value}>{orderInfo.orderDate}</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.label}>Payment Method:</Text>
              <Text style={styles.value}>{orderInfo.paymentMethod}</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.label}>Shipping Address:</Text>
              <Text style={styles.value}>{orderInfo.shippingAddress}</Text>
            </View>
          </View>
        </View>

        {/* Items Ordered Section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Items Ordered</Text>
          </View>
          <View style={styles.sectionContent}>
            {orderInfo.items.map((item, index) => (
              <View key={index} style={styles.itemRow}>
                <Text style={styles.itemName}>{item.name}</Text>
                <Text style={styles.itemPrice}>₱{item.price.toFixed(2)} x {item.quantity}</Text>
              </View>
            ))}
            <View style={styles.totalRow}>
              <Text style={styles.totalLabel}>Total Amount:</Text>
              <Text style={styles.totalAmount}>₱{totalAmount.toFixed(2)}</Text>
            </View>
          </View>
        </View>

        {/* Shipping Details Section */}
        <View style={styles.section}>
          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Shipping Details</Text>
          </View>
          <View style={styles.sectionContent}>
            <View style={styles.infoRow}>
              <Text style={styles.label}>Courier:</Text>
              <Text style={styles.value}>{orderInfo.courier}</Text>
            </View>
            <View style={styles.infoRow}>
              <Text style={styles.label}>Estimated Delivery:</Text>
              <Text style={styles.value}>{orderInfo.estimatedDelivery}</Text>
            </View>
          </View>
        </View>

        {/* Action Buttons */}
        <View style={styles.buttonContainer}>
          <TouchableOpacity 
            style={styles.primaryButton}
            onPress={() => navigation.navigate('ConsumerDB')}
          >
            <Text style={styles.primaryButtonText}>Continue Shopping</Text>
          </TouchableOpacity>
          
          <TouchableOpacity 
            style={styles.secondaryButton}
            onPress={() => navigation.navigate('MyPurchases')}
          >
            <Text style={styles.secondaryButtonText}>View My Orders</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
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
  headerSection: {
    backgroundColor: '#fff',
    alignItems: 'center',
    paddingVertical: 40,
    paddingHorizontal: 20,
    marginBottom: 20,
  },
  successIcon: {
    width: 80,
    height: 80,
    borderRadius: 40,
    backgroundColor: '#4CAF50',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 20,
  },
  mainTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#333',
    textAlign: 'center',
    marginBottom: 10,
  },
  thankYouText: {
    fontSize: 16,
    color: '#333',
    textAlign: 'center',
    marginBottom: 15,
  },
  processingText: {
    fontSize: 14,
    color: '#666',
    textAlign: 'center',
    lineHeight: 20,
  },
  section: {
    backgroundColor: '#fff',
    marginHorizontal: 15,
    marginBottom: 15,
    borderRadius: 8,
    overflow: 'hidden',
  },
  sectionHeader: {
    backgroundColor: '#E53E3E',
    paddingVertical: 12,
    paddingHorizontal: 15,
  },
  sectionTitle: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  sectionContent: {
    padding: 15,
  },
  infoRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 10,
  },
  label: {
    fontSize: 14,
    color: '#333',
    fontWeight: '600',
    flex: 1,
  },
  value: {
    fontSize: 14,
    color: '#666',
    flex: 2,
    textAlign: 'right',
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
    paddingVertical: 5,
  },
  itemName: {
    fontSize: 14,
    color: '#333',
    flex: 1,
  },
  itemPrice: {
    fontSize: 14,
    color: '#E53E3E',
    fontWeight: '600',
  },
  totalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 10,
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: '#eee',
  },
  totalLabel: {
    fontSize: 16,
    color: '#333',
    fontWeight: 'bold',
  },
  totalAmount: {
    fontSize: 18,
    color: '#E53E3E',
    fontWeight: 'bold',
  },
  buttonContainer: {
    padding: 20,
    gap: 12,
  },
  primaryButton: {
    backgroundColor: '#3FE0E8',
    paddingVertical: 15,
    paddingHorizontal: 30,
    borderRadius: 25,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  secondaryButton: {
    backgroundColor: '#fff',
    borderWidth: 2,
    borderColor: '#3FE0E8',
    paddingVertical: 15,
    paddingHorizontal: 30,
    borderRadius: 25,
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: '#3FE0E8',
    fontSize: 16,
    fontWeight: 'bold',
  },
  // Rating Modal Styles
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  ratingModal: {
    backgroundColor: '#fff',
    borderRadius: 20,
    padding: 30,
    width: '85%',
    maxWidth: 400,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 5,
  },
  ratingModalTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#333',
    marginBottom: 10,
    textAlign: 'center',
  },
  ratingModalSubtitle: {
    fontSize: 16,
    color: '#666',
    marginBottom: 5,
    textAlign: 'center',
  },
  ratingModalHint: {
    fontSize: 12,
    color: '#999',
    marginBottom: 30,
  },
  starContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginVertical: 20,
    gap: 10,
  },
  starButton: {
    padding: 5,
  },
  ratingLabel: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
    marginTop: 10,
    marginBottom: 20,
  },
  ratingButtonContainer: {
    flexDirection: 'row',
    gap: 15,
    marginTop: 20,
    width: '100%',
  },
  ratingButton: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 20,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipButton: {
    backgroundColor: '#f0f0f0',
    borderWidth: 1,
    borderColor: '#ddd',
  },
  skipButtonText: {
    color: '#666',
    fontSize: 16,
    fontWeight: '600',
  },
  submitButton: {
    backgroundColor: '#3FE0E8',
  },
  submitButtonDisabled: {
    backgroundColor: '#ccc',
  },
  submitButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
});
