import React, { useEffect, useState, useRef } from 'react';
import { View, Text, StyleSheet, ScrollView, ActivityIndicator, TextInput, TouchableOpacity } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { API_BASE_URL } from '../config/api';

export default function CustomerScreen({ route, navigation }) {
  const distributor = route?.params?.distributor;
  const backPressingRef = useRef(false);
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [shopId, setShopId] = useState(null);

  const handleBackPress = () => {
    if (backPressingRef.current) return;
    backPressingRef.current = true;
    navigation.goBack();
    setTimeout(() => { backPressingRef.current = false; }, 600);
  };

  useEffect(() => {
    if (distributor?.distributor_id) {
            fetch(`${API_BASE_URL}/get_shop_id.php?distributor_id=${distributor.distributor_id}`)
        .then(res => res.json())
        .then(data => {
          if (data.success) {
            setShopId(data.shop_id);
          }
        });
    }
  }, [distributor]);

  useEffect(() => {
    if (!shopId) return;

    setLoading(true);
    setError('');
            fetch(`${API_BASE_URL}/get_all_customers.php?shop_id=${shopId}`)
      .then(res => res.json())
      .then(data => {
        if (data.success && Array.isArray(data.customers)) {
          setCustomers(data.customers);
        } else {
          setCustomers([]);
        }
        setLoading(false);
      })
      .catch(err => {
        setError('Failed to fetch customers.');
        setLoading(false);
      });
  }, [shopId]);

  const filteredCustomers = customers.filter(c => {
    const q = search.toLowerCase();
    return (
      (c.full_name || c.name || '').toLowerCase().includes(q) ||
      c.email.toLowerCase().includes(q) ||
      ((c.contact_number || c.phone) && (c.contact_number || c.phone).toLowerCase().includes(q))
    );
  });

  return (
    <View style={styles.container}>
      <LinearGradient colors={["#3FE0E8", "#3578C9"]} style={styles.header}>
        <TouchableOpacity onPress={handleBackPress} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Customers</Text>
      </LinearGradient>
      <ScrollView style={styles.content}>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Customer Management</Text>
          <Text style={styles.cardText}>Manage your customer database and relationships.</Text>
        </View>
        <View style={styles.card}>
          <Text style={styles.cardTitle}>Customer Overview</Text>
          <Text style={styles.cardText}>• Total Customers: {filteredCustomers.length}</Text>
        </View>
        <TextInput
          style={styles.searchBar}
          placeholder="Search by name, email, or phone"
          value={search}
          onChangeText={setSearch}
        />
        {loading && <ActivityIndicator size="large" color="#3578C9" style={{ marginTop: 20 }} />}
        {error ? <Text style={{ color: 'red', marginTop: 10 }}>{error}</Text> : null}
        {filteredCustomers.map((customer) => (
          <View key={customer.consumer_id} style={styles.customerCard}>
            <Text style={styles.customerName}>{customer.full_name || customer.name}</Text>
            <Text style={styles.customerEmail}>{customer.email}</Text>
            <Text style={styles.customerPhone}>{customer.contact_number || customer.phone}</Text>
            <Text style={styles.customerStats}>
              Orders: {customer.order_count}  |  Last Order: {customer.last_order_date ? customer.last_order_date.split(' ')[0] : 'N/A'}
            </Text>
            <TouchableOpacity
              style={styles.ordersButton}
              onPress={() => navigation.navigate('CustomerOrders', { customer })}
            >
              <Text style={styles.ordersButtonText}>View Orders</Text>
            </TouchableOpacity>
          </View>
        ))}
        {!loading && filteredCustomers.length === 0 && !error && (
          <Text style={{ color: '#666', marginTop: 20 }}>No customers found.</Text>
        )}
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
    flexDirection: 'row',
    alignItems: 'center',
  },
  backButton: {
    marginRight: 10,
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
  searchBar: {
    backgroundColor: '#fff',
    borderRadius: 8,
    padding: 10,
    marginBottom: 16,
    fontSize: 16,
    borderWidth: 1,
    borderColor: '#e0eaf0',
  },
  customerCard: {
    backgroundColor: '#fff',
    borderRadius: 10,
    padding: 16,
    marginBottom: 12,
    elevation: 1,
    shadowColor: '#3578C9',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 2,
  },
  customerName: {
    fontSize: 16,
    fontWeight: 'bold',
    color: '#3578C9',
  },
  customerEmail: {
    fontSize: 15,
    color: '#666',
    marginTop: 2,
  },
  customerPhone: {
    fontSize: 15,
    color: '#888',
    marginTop: 2,
  },
  customerStats: {
    fontSize: 14,
    color: '#3578C9',
    marginTop: 6,
    marginBottom: 8,
  },
  ordersButton: {
    backgroundColor: '#3578C9',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 16,
    alignSelf: 'flex-start',
  },
  ordersButtonText: {
    color: '#fff',
    fontWeight: 'bold',
    fontSize: 15,
  },
}); 