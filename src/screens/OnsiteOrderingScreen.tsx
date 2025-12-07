import React, { useEffect, useState } from 'react';
import { View, Text, FlatList, Button, TextInput, StyleSheet } from 'react-native';

interface Container {
  id: number;
  name: string;
  stock: number;
  price: number;
}

const mockContainers: Container[] = [
  { id: 1, name: '5 Gallon', stock: 20, price: 50 },
  { id: 2, name: '3 Gallon', stock: 10, price: 35 },
  // ...add more containers as needed
];

export default function OnsiteOrderingScreen() {
  const [containers, setContainers] = useState<Container[]>([]);
  const [selected, setSelected] = useState<Container | null>(null);
  const [quantity, setQuantity] = useState<string>('1');

  useEffect(() => {
    // Replace with API call to fetch containers for the shop
    setContainers(mockContainers);
  }, []);

  const handleOrder = () => {
    if (selected && Number(quantity) > 0 && Number(quantity) <= selected.stock) {
      // Replace with API call to record onsite order
      alert(`Ordered ${quantity} x ${selected.name}`);
      setQuantity('1');
      setSelected(null);
    } else {
      alert('Invalid quantity or no container selected');
    }
  };

  return (
    <View style={styles.container}>
      <Text style={styles.title}>Onsite Ordering</Text>
      <FlatList
        data={containers}
        keyExtractor={item => item.id.toString()}
        renderItem={({ item }) => (
          <View style={styles.item}>
            <Text>{item.name} - Stock: {item.stock} - ₱{item.price}</Text>
            <Button title="Select" onPress={() => setSelected(item)} />
          </View>
        )}
      />
      {selected && (
        <View style={styles.orderBox}>
          <Text>Ordering: {selected.name}</Text>
          <TextInput
            style={styles.input}
            keyboardType="numeric"
            value={quantity}
            onChangeText={setQuantity}
            placeholder="Quantity"
          />
          <Button title="Record Order" onPress={handleOrder} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 16 },
  title: { fontSize: 22, fontWeight: 'bold', marginBottom: 12 },
  item: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginVertical: 6 },
  orderBox: { marginTop: 20, padding: 10, backgroundColor: '#f0f0f0', borderRadius: 8 },
  input: { borderWidth: 1, borderColor: '#ccc', padding: 8, marginVertical: 8, width: 80 }
});
