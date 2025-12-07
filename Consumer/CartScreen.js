import React, { useContext, useState } from 'react';
import { View, Text, StyleSheet, FlatList, TouchableOpacity, Image, SafeAreaView, Alert } from 'react-native';
import { CartContext } from './CartContext';
import GallonsImg from '../assets/Gallons.jpg';
import { Ionicons, MaterialIcons, FontAwesome5 } from '@expo/vector-icons';
import { API_BASE_URL } from '../config/api';

export default function CartScreen({ route, navigation }) {
  const { cartItems, updateQuantity, removeFromCart, clearCart } = useContext(CartContext);
  const { user, onOrderPlaced } = route.params || {};
  const [isEditing, setIsEditing] = useState(false);
  const [selectedItems, setSelectedItems] = useState([]);

  // Group items by shop
  const itemsByShop = cartItems.reduce((groups, item) => {
    if (!groups[item.shopName]) {
      groups[item.shopName] = [];
    }
    groups[item.shopName].push(item);
    return groups;
  }, {});

  const total = cartItems.reduce((sum, item) => sum + Number(item.price) * item.quantity, 0);

  const toggleItemSelection = (itemId) => {
    setSelectedItems(prev => 
      prev.includes(itemId) 
        ? prev.filter(id => id !== itemId)
        : [...prev, itemId]
    );
  };

  const handleDeleteSelected = () => {
    if (selectedItems.length === 0) return;
    
    Alert.alert(
      'Remove Items',
      `Are you sure you want to remove ${selectedItems.length} item(s) from your cart?`,
      [
        {
          text: 'Cancel',
          style: 'cancel',
          onPress: () => {
            // User cancelled, do nothing
          }
        },
        {
          text: 'Remove',
          style: 'destructive',
          onPress: () => {
            // User confirmed, proceed with removal
            selectedItems.forEach(itemId => removeFromCart(itemId));
            setSelectedItems([]);
            setIsEditing(false);
          }
        }
      ]
    );
  };

  const renderShopItems = ({ item: shopName }) => {
    const shopItems = itemsByShop[shopName];
    
    return (
      <View style={styles.shopContainer}>
        <View style={styles.shopHeader}>
          <FontAwesome5 name="store" size={20} color="#666" />
          <Text style={styles.shopName}>{shopName}</Text>
          <TouchableOpacity onPress={() => setIsEditing(!isEditing)}>
            <Text style={styles.editText}>{isEditing ? 'Done' : 'Edit'}</Text>
          </TouchableOpacity>
        </View>

        {shopItems.map((item) => (
          <View key={item.container_id} style={styles.itemContainer}>
            {isEditing && (
              <TouchableOpacity 
                style={styles.checkbox}
                onPress={() => toggleItemSelection(item.container_id)}
              >
                <View style={[
                  styles.checkboxInner,
                  selectedItems.includes(item.container_id) && styles.checkboxChecked
                ]}>
                  {selectedItems.includes(item.container_id) && (
                    <Ionicons name="checkmark" size={16} color="#fff" />
                  )}
                </View>
              </TouchableOpacity>
            )}
            
            {item.image_base64 ? (
              <Image 
                source={{ uri: `data:image/jpeg;base64,${item.image_base64}` }} 
                style={styles.itemImage} 
                resizeMode="cover"
              />
            ) : item.image_path ? (
              <Image 
                source={{ uri: `${API_BASE_URL}/${item.image_path}` }} 
                style={styles.itemImage} 
                resizeMode="cover"
              />
            ) : (
              <Image source={GallonsImg} style={styles.itemImage} resizeMode="contain" />
            )}
            <View style={styles.itemDetails}>
              <Text style={styles.itemName}>{item.container_name || item.Container_Name}</Text>
              <Text style={styles.itemType}>{item.container_type}</Text>
              <Text style={styles.itemPrice}>₱{Number(item.price).toFixed(2)}</Text>
              
              <View style={styles.quantityContainer}>
                <TouchableOpacity 
                  style={styles.quantityButton}
                  onPress={() => updateQuantity(item.container_id, item.quantity - 1)}
                >
                  <Text style={styles.quantityButtonText}>−</Text>
                </TouchableOpacity>
                
                <Text style={styles.quantityText}>{item.quantity}</Text>
                
                <TouchableOpacity 
                  style={styles.quantityButton}
                  onPress={() => updateQuantity(item.container_id, item.quantity + 1)}
                >
                  <Text style={styles.quantityButtonText}>+</Text>
                </TouchableOpacity>

                {!isEditing && (
                  <TouchableOpacity 
                    style={styles.removeButton}
                    onPress={() => removeFromCart(item.container_id)}
                  >
                    <Ionicons name="close" size={20} color="#ff4d4f" />
                  </TouchableOpacity>
                )}
              </View>
            </View>
          </View>
        ))}
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <TouchableOpacity onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={24} color="#333" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Your Cart</Text>
        <View style={{ width: 24 }} />
      </View>

      {cartItems.length === 0 ? (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyText}>Your cart is empty</Text>
        </View>
      ) : (
        <FlatList
          data={Object.keys(itemsByShop)}
          renderItem={renderShopItems}
          keyExtractor={(item) => item}
          contentContainerStyle={styles.listContainer}
        />
      )}

      <View style={styles.footer}>
        {isEditing ? (
          <View style={styles.editFooter}>
            <TouchableOpacity
              style={[styles.deleteButton, selectedItems.length === 0 && styles.disabledButton]}
              onPress={handleDeleteSelected}
              disabled={selectedItems.length === 0}
            >
              <Text style={styles.deleteButtonText}>Delete Selected ({selectedItems.length})</Text>
            </TouchableOpacity>
          </View>
        ) : (
          <>
            <View style={styles.totalContainer}>
              <Text style={styles.totalLabel}>Total:</Text>
              <Text style={styles.totalAmount}>₱{total.toFixed(2)}</Text>
            </View>

            <TouchableOpacity
              style={[styles.checkoutButton, cartItems.length === 0 && styles.disabledButton]}
              onPress={() => {
                if (cartItems.length > 0) {
                  navigation.navigate('CartCheckout', { user, onOrderPlaced });
                }
              }}
              disabled={cartItems.length === 0}
            >
              <Text style={styles.checkoutButtonText}>Proceed to Checkout</Text>
            </TouchableOpacity>

            {cartItems.length > 0 && (
              <TouchableOpacity onPress={clearCart} style={styles.clearButton}>
                <Text style={styles.clearButtonText}>Clear Cart</Text>
              </TouchableOpacity>
            )}
          </>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8f8f8',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: '#fff',
    borderBottomWidth: 1,
    borderBottomColor: '#eee',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#333',
  },
  listContainer: {
    padding: 12,
  },
  shopContainer: {
    backgroundColor: '#fff',
    borderRadius: 8,
    marginBottom: 12,
    overflow: 'hidden',
  },
  shopHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  shopName: {
    flex: 1,
    fontSize: 16,
    fontWeight: '500',
    marginLeft: 8,
    color: '#333',
  },
  editText: {
    color: '#666',
    fontSize: 14,
  },
  itemContainer: {
    flexDirection: 'row',
    padding: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#f0f0f0',
  },
  itemImage: {
    width: 80,
    height: 80,
    borderRadius: 4,
    marginRight: 12,
  },
  itemDetails: {
    flex: 1,
  },
  itemName: {
    fontSize: 15,
    color: '#333',
    marginBottom: 4,
  },
  itemType: {
    fontSize: 14,
    color: '#666',
    marginBottom: 4,
  },
  itemPrice: {
    fontSize: 16,
    fontWeight: '600',
    color: '#3FE0E8',
    marginBottom: 8,
  },
  quantityContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 8,
  },
  quantityButton: {
    width: 28,
    height: 28,
    borderWidth: 1,
    borderColor: '#ddd',
    borderRadius: 4,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  quantityButtonText: {
    fontSize: 16,
    color: '#666',
  },
  quantityText: {
    width: 40,
    textAlign: 'center',
    fontSize: 15,
    color: '#333',
  },
  removeButton: {
    marginLeft: 'auto',
    padding: 4,
  },
  footer: {
    backgroundColor: '#fff',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderTopColor: '#eee',
  },
  totalContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginBottom: 12,
  },
  totalLabel: {
    fontSize: 16,
    color: '#333',
    marginRight: 8,
  },
  totalAmount: {
    fontSize: 18,
    fontWeight: '600',
    color: '#3FE0E8',
  },
  checkoutButton: {
    backgroundColor: '#3FE0E8',
    borderRadius: 25,
    paddingVertical: 12,
    alignItems: 'center',
    marginBottom: 8,
  },
  checkoutButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
  clearButton: {
    alignItems: 'center',
    paddingVertical: 8,
  },
  clearButtonText: {
    color: '#ff4d4f',
    fontSize: 14,
  },
  disabledButton: {
    opacity: 0.5,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 16,
    color: '#666',
  },
  checkbox: {
    padding: 8,
    marginRight: 8,
  },
  checkboxInner: {
    width: 22,
    height: 22,
    borderRadius: 4,
    borderWidth: 2,
    borderColor: '#3FE0E8',
    justifyContent: 'center',
    alignItems: 'center',
  },
  checkboxChecked: {
    backgroundColor: '#3FE0E8',
  },
  editFooter: {
    padding: 16,
  },
  deleteButton: {
    backgroundColor: '#ff4d4f',
    borderRadius: 25,
    paddingVertical: 12,
    alignItems: 'center',
  },
  deleteButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: '600',
  },
}); 