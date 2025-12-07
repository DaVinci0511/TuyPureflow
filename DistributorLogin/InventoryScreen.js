import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Modal, TextInput, Platform, Image } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as ImagePicker from 'expo-image-picker';
import { API_BASE_URL } from '../config/api';
import { Ionicons, MaterialIcons } from '@expo/vector-icons';

export default function InventoryScreen({ navigation, route }) {
  const backPressingRef = useRef(false);
  const handleBackPress = () => {
    if (backPressingRef.current) return;
    backPressingRef.current = true;
    navigation.goBack();
    setTimeout(() => { backPressingRef.current = false; }, 600);
  };
  const [modalVisible, setModalVisible] = useState(false);
  const [items, setItems] = useState([]);
  const [itemName, setItemName] = useState('');
  const [itemQty, setItemQty] = useState('');
  const [editModalVisible, setEditModalVisible] = useState(false);
  const [editIndex, setEditIndex] = useState(null);
  const [editName, setEditName] = useState('');
  const [editQty, setEditQty] = useState('');
  const [containers, setContainers] = useState([
    { name: 'Container 1', stock: 45, damaged: 0 },
    { name: 'Container 2', stock: 30, damaged: 0 },
  ]);
  const [containerModalVisible, setContainerModalVisible] = useState(false);
  const [newContainerName, setNewContainerName] = useState('');
  const [newContainerType, setNewContainerType] = useState(null); // Will store container_type_id
  const [newContainerPrice, setNewContainerPrice] = useState('');
  const [newContainerRefillPrice, setNewContainerRefillPrice] = useState('');
  const [editContainerIndex, setEditContainerIndex] = useState(null);
  const [editContainerName, setEditContainerName] = useState('');
  const [editContainerType, setEditContainerType] = useState(null); // Will store container_type_id
  const [editContainerPrice, setEditContainerPrice] = useState('');
  const [editContainerRefillPrice, setEditContainerRefillPrice] = useState('');
  const [newContainerImage, setNewContainerImage] = useState(null); // { uri, base64 }
  const [editContainerImage, setEditContainerImage] = useState(null); // { uri, base64 }
  const [actionLog, setActionLog] = useState([]);
  const [lastUpdate, setLastUpdate] = useState(new Date());
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [shopId, setShopId] = useState(null);
  const [containerTypes, setContainerTypes] = useState([]); // Store container types from database

  // Compatibility helper for expo-image-picker media type enum across SDKs
  const getImagesMediaType = () => {
    // Newer SDKs expose MediaType; older SDKs use MediaTypeOptions
    return (ImagePicker && ImagePicker.MediaType && ImagePicker.MediaType.Images)
      || (ImagePicker && ImagePicker.MediaTypeOptions && ImagePicker.MediaTypeOptions.Images)
      || undefined;
  };

  // Using centralized API base URL

  const distributor = route?.params?.distributor;

  useEffect(() => {
    if (distributor && distributor.distributor_id) {
      // Fetch shop_id for this distributor
      fetch(`${API_BASE_URL}/get_shop_id.php?distributor_id=${distributor.distributor_id}`)
        .then(async res => {
          const rawText = await res.text();
          try {
            return rawText ? JSON.parse(rawText) : null;
          } catch (parseError) {
            console.error('Failed to parse shop_id response:', rawText?.slice(0, 200));
            return null;
          }
        })
        .then(data => {
          if (data && data.success && data.shop_id) setShopId(data.shop_id);
        })
        .catch(err => {
          console.error('Error fetching shop_id:', err);
        });
    }
  }, [distributor]);

  useEffect(() => {
    loadContainerTypes();
  }, []);

  useEffect(() => {
    if (shopId) loadContainers();
  }, [shopId]);

  const loadContainerTypes = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/get_container_types.php`);
      const rawText = await response.text();
      let data = null;
      
      try {
        data = rawText ? JSON.parse(rawText) : null;
      } catch (parseError) {
        console.error('Failed to parse container types response:', rawText?.slice(0, 200));
        setError('Network error: JSON Parse error - Invalid response from server');
        return;
      }
      
      if (!data) {
        setError('Empty response from server');
        return;
      }
      
      if (data.success && data.container_types && data.container_types.length > 0) {
        setContainerTypes(data.container_types);
        // Set default to first type if available
        if (!newContainerType && data.container_types.length > 0) {
          setNewContainerType(data.container_types[0].container_type_id);
        }
      } else {
        setError(data.error || 'Failed to load container types');
      }
    } catch (err) {
      console.error('Error loading container types:', err);
      setError('Network error: ' + (err.message || 'Unable to connect to server'));
    }
  };

  const loadContainers = async () => {
    if (!shopId) return;
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/container.php?shop_id=${shopId}`);
      const rawText = await response.text();
      let data = null;
      
      try {
        data = rawText ? JSON.parse(rawText) : null;
      } catch (parseError) {
        console.error('Failed to parse containers response:', rawText?.slice(0, 200));
        setError('Network error: JSON Parse error - Unexpected end of input');
        setLoading(false);
        return;
      }
      
      if (!data) {
        setError('Empty response from server');
        setLoading(false);
        return;
      }
      
      if (data.success) {
        setContainers(data.containers.map(container => ({
          id: container.container_id,
          name: container.container_name || container.Container_Name, // map container_name from backend
          container_type: container.container_type,
          container_type_id: container.container_type_id,
          price: (container.price_with_container !== undefined && container.price_with_container !== null)
            ? parseFloat(container.price_with_container) || 0
            : (container.price !== undefined && container.price !== null)
              ? parseFloat(container.price) || 0
              : 0,
          refill_price: (container.price_refill !== undefined && container.price_refill !== null)
            ? parseFloat(container.price_refill) || 0
            : (container.refill_price !== undefined && container.refill_price !== null)
              ? parseFloat(container.refill_price) || 0
            : (container.Refill_Price !== undefined && container.Refill_Price !== null)
                ? parseFloat(container.Refill_Price) || 0
              : null,
          stock: parseInt(container.stock_quantity) || 0,
          damaged: parseInt(container.damaged_container || container.damaged_quantity || 0),
          image_path: container.image_path || null,
          image_base64: container.image_base64 || null
        })));
        setError(''); // Clear any previous errors on success
      } else {
        setError(data.error || 'Failed to load containers');
      }
    } catch (err) {
      console.error('Error loading containers:', err);
      setError('Network error: ' + (err.message || 'Unable to connect to server'));
    } finally {
      setLoading(false);
    }
  };

  const handleAddItem = () => {
    if (itemName && itemQty) {
      setItems([...items, { name: itemName, qty: itemQty }]);
      setItemName('');
      setItemQty('');
      setModalVisible(false);
      updateLast();
    }
  };

  const handleEditItem = (idx) => {
    setEditIndex(idx);
    setEditName(items[idx].name);
    setEditQty(items[idx].qty);
    setEditModalVisible(true);
  };

  const handleSaveEdit = () => {
    if (editName && editQty) {
      const updated = [...items];
      updated[editIndex] = { name: editName, qty: editQty };
      setItems(updated);
      setEditModalVisible(false);
      updateLast();
    }
  };

  const handleDeleteItem = (idx) => {
    setItems(items.filter((_, i) => i !== idx));
    updateLast();
  };

  const handleAddContainer = async () => {
    if (!shopId) return;
    if (newContainerName && newContainerPrice !== '' && !isNaN(Number(newContainerPrice)) && newContainerType !== null) {
      setLoading(true);
      try {
        const response = await fetch(`${API_BASE_URL}/container.php`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            shop_id: shopId,
            container_name: newContainerName,
            Container_Name: newContainerName, // fallback for backward compatibility
            container_type_id: newContainerType,
            container_type: newContainerType, // fallback
            price_with_container: parseFloat(newContainerPrice),
            price: parseFloat(newContainerPrice), // fallback for backward compatibility
            price_refill: newContainerRefillPrice !== '' ? parseFloat(newContainerRefillPrice) : null,
            Refill_Price: newContainerRefillPrice !== '' ? parseFloat(newContainerRefillPrice) : null, // fallback
            stock_quantity: 0,
            damaged_container: 0,
            damaged_quantity: 0, // fallback
            image_base64: newContainerImage?.base64 || null
          })
        });
        
        const rawText = await response.text();
        let data = null;
        
        try {
          data = rawText ? JSON.parse(rawText) : null;
        } catch (parseError) {
          console.error('Failed to parse add container response:', rawText?.slice(0, 200));
          setError('Network error: JSON Parse error - Invalid response from server');
          setLoading(false);
          return;
        }
        
        if (!data) {
          setError('Empty response from server');
          setLoading(false);
          return;
        }
        
        if (data.success) {
          setNewContainerName('');
          setNewContainerType(containerTypes.length > 0 ? containerTypes[0].container_type_id : null);
          setNewContainerPrice('');
          setNewContainerImage(null);
          setNewContainerRefillPrice('');
          setContainerModalVisible(false);
          updateLast();
          loadContainers(); // Reload containers from database
        } else {
          setError(data.error || 'Failed to add container');
        }
      } catch (err) {
        setError('Network error: ' + err.message);
      } finally {
        setLoading(false);
      }
    }
  };

  const handleRemoveContainer = async (idx) => {
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/container.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'delete',
          container_id: containers[idx].id
        })
      });
      const responseText = await response.text();
      let data;
      try {
        data = JSON.parse(responseText);
      } catch (parseError) {
        setError('Invalid JSON response from server: ' + responseText);
        setLoading(false);
        return;
      }
      if (data.success) {
        updateLast();
        loadContainers();
      } else {
        setError(data.error || 'Failed to delete container');
      }
    } catch (err) {
      setError('Network error: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  const handleEditContainer = (idx) => {
    setEditContainerIndex(idx);
    setEditContainerName(containers[idx].name);
    setEditContainerType(containers[idx].container_type_id || containers[idx].container_type || (containerTypes.length > 0 ? containerTypes[0].container_type_id : null));
    setEditContainerPrice(containers[idx].price ? String(containers[idx].price) : '');
    setEditContainerImage(null);
    setEditContainerRefillPrice(containers[idx].refill_price ? String(containers[idx].refill_price) : '');
    setContainerModalVisible(true);
  };

  const handleSaveContainerEdit = async () => {
    if (editContainerName && editContainerPrice !== '' && !isNaN(Number(editContainerPrice)) && editContainerType !== null) {
      setLoading(true);
      try {
        const response = await fetch(`${API_BASE_URL}/container.php`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            container_id: containers[editContainerIndex].id,
            container_name: editContainerName,
            Container_Name: editContainerName, // fallback
            container_type_id: editContainerType,
            container_type: editContainerType, // fallback
            price_with_container: parseFloat(editContainerPrice),
            price: parseFloat(editContainerPrice), // fallback for backward compatibility
            price_refill: editContainerRefillPrice !== '' ? parseFloat(editContainerRefillPrice) : null,
            Refill_Price: editContainerRefillPrice !== '' ? parseFloat(editContainerRefillPrice) : null, // fallback
            stock_quantity: containers[editContainerIndex].stock,
            damaged_container: containers[editContainerIndex].damaged,
            damaged_quantity: containers[editContainerIndex].damaged, // fallback
            image_base64: editContainerImage?.base64 || null
          })
        });
        
        const rawText = await response.text();
        let data = null;
        
        try {
          data = rawText ? JSON.parse(rawText) : null;
        } catch (parseError) {
          console.error('Failed to parse update container response:', rawText?.slice(0, 200));
          setError('Network error: JSON Parse error - Invalid response from server');
          setLoading(false);
          return;
        }
        
        if (!data) {
          setError('Empty response from server');
          setLoading(false);
          return;
        }
        
        if (data.success) {
          setEditContainerIndex(null);
          setEditContainerName('');
          setEditContainerType(containerTypes.length > 0 ? containerTypes[0].container_type_id : null);
          setEditContainerPrice('');
          setEditContainerImage(null);
          setEditContainerRefillPrice('');
          setContainerModalVisible(false);
          updateLast();
          loadContainers(); // Reload containers from database
        } else {
          setError(data.error || 'Failed to update container');
        }
      } catch (err) {
        setError('Network error: ' + err.message);
      } finally {
        setLoading(false);
      }
    }
  };

  // Update stock
  const handleStockChange = async (idx, delta) => {
    const updatedStock = Math.max(0, containers[idx].stock + delta);
    setLoading(true);
    try {
      const container = containers[idx];
      // Only send fields that need to be updated
      const updatePayload = {
        container_id: container.id,
        stock_quantity: updatedStock,
        damaged_container: container.damaged || 0
      };
      
      const response = await fetch(`${API_BASE_URL}/container.php`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatePayload)
      });
      
      const responseText = await response.text();
      let data;
      try {
        data = JSON.parse(responseText);
      } catch (parseError) {
        console.error('Failed to parse response:', responseText);
        setError('Invalid response from server');
        setLoading(false);
        return;
      }
      
      if (data.success) {
        setActionLog(log => [
          { type: delta > 0 ? 'Add Stock' : 'Remove Stock', msg: `${delta > 0 ? 'Added' : 'Removed'} ${Math.abs(delta)} to ${container.name}`, time: new Date() },
          ...log
        ]);
        updateLast();
        loadContainers(); // Reload containers from database
      } else {
        setError(data.error || 'Failed to update stock');
      }
    } catch (err) {
      console.error('Stock update error:', err);
      setError('Network error: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  // Update damaged
  const handleDamagedChange = async (idx, delta) => {
    setLoading(true);
    try {
      const container = containers[idx];
      let updatedStock = container.stock;
      let updatedDamaged = container.damaged || 0;
      
      if (delta > 0) {
        // Mark as damaged - reduce stock if available
        if (updatedStock >= delta) {
          updatedStock = Math.max(0, updatedStock - delta);
          updatedDamaged = updatedDamaged + delta;
          setActionLog(log => [
            { type: 'Mark Damaged', msg: `Marked ${Math.abs(delta)} as damaged in ${container.name}`, time: new Date() },
            ...log
          ]);
        } else {
          // Not enough stock to mark as damaged
          setError(`Not enough stock. Available: ${updatedStock}, trying to mark: ${delta}`);
          setLoading(false);
          return;
        }
      } else if (delta < 0 && updatedDamaged > 0) {
        // Restore from damaged - add back to stock
        const restoreAmount = Math.min(Math.abs(delta), updatedDamaged);
        updatedDamaged = Math.max(0, updatedDamaged - restoreAmount);
        updatedStock = updatedStock + restoreAmount;
        setActionLog(log => [
          { type: 'Restore', msg: `Restored ${restoreAmount} from damaged to stock in ${container.name}`, time: new Date() },
          ...log
        ]);
      }
      
      const updatePayload = {
        container_id: container.id,
        stock_quantity: updatedStock,
        damaged_container: updatedDamaged
      };
      
      // Include container_type_id if available (required for proper updates)
      if (container.container_type_id) {
        updatePayload.container_type_id = container.container_type_id;
      } else if (container.container_type) {
        // Fallback: send type name if ID not available
        updatePayload.container_type = container.container_type;
      }
      
      const response = await fetch(`${API_BASE_URL}/container.php`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updatePayload)
      });
      
      const responseText = await response.text();
      let data;
      try {
        data = JSON.parse(responseText);
      } catch (parseError) {
        console.error('Failed to parse response:', responseText);
        setError('Invalid response from server');
        setLoading(false);
        return;
      }
      
      if (data.success) {
        updateLast();
        loadContainers(); // Reload containers from database
      } else {
        setError(data.error || 'Failed to update damaged quantity');
      }
    } catch (err) {
      console.error('Damaged update error:', err);
      setError('Network error: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  // Update lastUpdate on any inventory change
  const updateLast = () => setLastUpdate(new Date());

  return (
    <View style={styles.container}>
      <LinearGradient colors={["#3FE0E8", "#3578C9"]} style={styles.header}>
        <TouchableOpacity onPress={handleBackPress} style={{ padding: 6 }}>
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Inventory</Text>
        <Text style={styles.lastUpdate}>Last Update: {lastUpdate.toLocaleString()}</Text>
      </LinearGradient>
      <ScrollView style={styles.content} contentContainerStyle={{ paddingBottom: 40 }}>
        {error ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity style={styles.retryButton} onPress={() => setError('')}>
              <Text style={styles.retryButtonText}>Dismiss</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        
        {loading ? (
          <View style={styles.loadingCard}>
            <Text style={styles.loadingText}>Loading...</Text>
          </View>
        ) : null}
        
        <View style={styles.card}>
          <Text style={styles.sectionHeader}>Container Management</Text>
          <TouchableOpacity style={styles.fullButton} onPress={() => { setEditContainerIndex(null); setContainerModalVisible(true); }}>
            <Ionicons name="add-circle" size={22} color="#fff" style={{ marginRight: 8 }} />
            <Text style={styles.fullButtonText}>Add Container</Text>
          </TouchableOpacity>
          {containers.map((container, idx) => (
            <View key={container.id || idx} style={styles.itemRow}>
              {container.image_base64 ? (
                <Image source={{ uri: `data:image/jpeg;base64,${container.image_base64}` }} style={styles.containerImage} />
              ) : container.image_path ? (
                <Image source={{ uri: `${API_BASE_URL}/${container.image_path}` }} style={styles.containerImage} />
              ) : null}
              <Text style={styles.cardText}>{container.name} <Text style={styles.typeText}>({container.container_type || 'Container'})</Text>: ₱{(container.price && !isNaN(container.price)) ? container.price.toFixed(2) : '0.00'}{(container.refill_price !== null && container.refill_price !== undefined && !isNaN(container.refill_price)) ? ` • Refill: ₱${Number(container.refill_price).toFixed(2)}` : ''} | {container.stock} units <Text style={styles.damagedText}>(Damaged: {container.damaged})</Text></Text>
              <View style={styles.actionRow}>
                <TouchableOpacity onPress={() => handleStockChange(idx, 1)} style={styles.iconBtn}><Ionicons name="add" size={18} color="#3FE0E8" /></TouchableOpacity>
                <TouchableOpacity onPress={() => handleStockChange(idx, -1)} style={styles.iconBtn}><Ionicons name="remove" size={18} color="#3FE0E8" /></TouchableOpacity>
                <TouchableOpacity onPress={() => handleDamagedChange(idx, 1)} style={styles.iconBtn}><MaterialIcons name="report-problem" size={18} color="#ff3b30" /></TouchableOpacity>
                <TouchableOpacity onPress={() => handleDamagedChange(idx, -1)} style={styles.iconBtn}><Ionicons name="refresh" size={18} color="#3578C9" /></TouchableOpacity>
                <TouchableOpacity onPress={() => handleEditContainer(idx)} style={styles.iconBtn}><MaterialIcons name="edit" size={18} color="#3578C9" /></TouchableOpacity>
                <TouchableOpacity onPress={() => handleRemoveContainer(idx)} style={[styles.iconBtn, { backgroundColor: '#ff3b30' }]}><MaterialIcons name="delete" size={18} color="#fff" /></TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
        <View style={styles.card}>
          <Text style={styles.sectionHeader}>Current Stock</Text>
          {containers.map((container, idx) => (
            <Text key={container.id || idx} style={styles.cardText}>• {container.name}: {container.stock} units available</Text>
          ))}
          <Text style={styles.cardText}>• Damaged Containers: {containers.reduce((sum, c) => sum + c.damaged, 0)} units</Text>
        </View>
      </ScrollView>
      {/* Inventory Action Log */}
      {actionLog.length > 0 && (
        <View style={styles.logCard}>
          <Text style={styles.sectionHeader}>Inventory Log</Text>
          <ScrollView style={{ maxHeight: 120 }}>
            {actionLog.slice(0, 10).map((log, idx) => (
              <Text key={idx} style={styles.logText}>{log.type}: {log.msg} ({log.time.toLocaleTimeString()})</Text>
            ))}
          </ScrollView>
        </View>
      )}
      {/* Container Modal (Add/Rename) */}
      <Modal
        visible={containerModalVisible}
        animationType="slide"
        transparent
        onRequestClose={() => setContainerModalVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>{editContainerIndex !== null ? 'Rename Container' : 'Add New Container'}</Text>
            <TextInput
              style={styles.input}
              placeholder="Container Name"
              value={editContainerIndex !== null ? editContainerName : newContainerName}
              onChangeText={editContainerIndex !== null ? setEditContainerName : setNewContainerName}
            />
            <TextInput
              style={styles.input}
              placeholder="Price (₱)"
              value={editContainerIndex !== null ? editContainerPrice : newContainerPrice}
              onChangeText={editContainerIndex !== null ? setEditContainerPrice : setNewContainerPrice}
              keyboardType="numeric"
            />
            <TextInput
              style={styles.input}
              placeholder="Refill Price (₱)"
              value={editContainerIndex !== null ? editContainerRefillPrice : newContainerRefillPrice}
              onChangeText={editContainerIndex !== null ? setEditContainerRefillPrice : setNewContainerRefillPrice}
              keyboardType="numeric"
            />
            {/* Image picker / camera */}
            <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 14 }}>
              {(editContainerIndex !== null ? editContainerImage : newContainerImage)?.uri ? (
                <Image source={{ uri: (editContainerIndex !== null ? editContainerImage : newContainerImage).uri }} style={styles.previewImage} />
              ) : null}
              <TouchableOpacity
                style={[styles.typeBtn, styles.pickBtn]}
                onPress={async () => {
                  try {
                    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
                    if (perm.status !== 'granted') {
                      setError('Media Library permission not granted');
                      return;
                    }
                    const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: getImagesMediaType(), base64: true, quality: 0.7 });
                    if (!result.canceled) {
                      const asset = result.assets[0];
                      const picked = { uri: asset.uri, base64: asset.base64 };
                      if (editContainerIndex !== null) setEditContainerImage(picked); else setNewContainerImage(picked);
                    }
                  } catch (e) {
                    setError('Image picker error: ' + (e?.message || String(e)));
                  }
                }}
              >
                <Text style={styles.typeBtnText}>{(editContainerIndex !== null ? editContainerImage : newContainerImage)?.uri ? 'Change Photo' : 'Pick Photo'}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.typeBtn, styles.pickBtn]}
                onPress={async () => {
                  try {
                    const { status } = await ImagePicker.requestCameraPermissionsAsync();
                    if (status !== 'granted') {
                      setError('Camera permission not granted');
                      return;
                    }
                    const result = await ImagePicker.launchCameraAsync({ base64: true, quality: 0.7 });
                    if (!result.canceled) {
                      const asset = result.assets[0];
                      const captured = { uri: asset.uri, base64: asset.base64 };
                      if (editContainerIndex !== null) setEditContainerImage(captured); else setNewContainerImage(captured);
                    }
                  } catch (e) {
                    setError('Camera error: ' + (e?.message || String(e)));
                  }
                }}
              >
                <Text style={styles.typeBtnText}>Take Photo</Text>
              </TouchableOpacity>
            </View>
            {/* Type Selection */}
            <View style={{ marginBottom: 14 }}>
              <Text style={{ marginBottom: 8, fontSize: 16, fontWeight: 'bold' }}>Type:</Text>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {containerTypes.map((type) => {
                  const currentType = editContainerIndex !== null ? editContainerType : newContainerType;
                  const isSelected = currentType === type.container_type_id;
                  return (
              <TouchableOpacity
                      key={type.container_type_id}
                      style={[styles.typeBtn, isSelected && styles.typeBtnActive]}
                      onPress={() => editContainerIndex !== null ? setEditContainerType(type.container_type_id) : setNewContainerType(type.container_type_id)}
              >
                      <Text style={[styles.typeBtnText, isSelected && { color: '#fff' }]}>{type.type}</Text>
              </TouchableOpacity>
                  );
                })}
              </View>
            </View>
            <View style={styles.modalActions}>
              <TouchableOpacity style={styles.modalButton} onPress={editContainerIndex !== null ? handleSaveContainerEdit : handleAddContainer}>
                <Text style={styles.modalButtonText}>{editContainerIndex !== null ? 'Save' : 'Add'}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={[styles.modalButton, { backgroundColor: '#ccc' }]} onPress={() => { 
                setContainerModalVisible(false); 
                setEditContainerIndex(null); 
                setEditContainerName(''); 
                setNewContainerName(''); 
                setEditContainerType(containerTypes.length > 0 ? containerTypes[0].container_type_id : null); 
                setNewContainerType(containerTypes.length > 0 ? containerTypes[0].container_type_id : null); 
                setEditContainerPrice(''); 
                setNewContainerPrice(''); 
                setEditContainerRefillPrice('');
                setNewContainerRefillPrice('');
                setEditContainerImage(null);
                setNewContainerImage(null);
              }}>
                <Text style={[styles.modalButtonText, { color: '#3578C9' }]}>Cancel</Text>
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
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
  },
  lastUpdate: {
    color: '#fff',
    fontSize: 13,
    marginTop: 2,
    marginBottom: 2,
    fontStyle: 'italic',
    textAlign: 'right',
    opacity: 0.85,
  },
  content: {
    flex: 1,
    padding: 20,
  },
  card: {
    backgroundColor: '#fff',
    borderRadius: 18,
    padding: 20,
    marginBottom: 22,
    elevation: 3,
    shadowColor: '#3578C9',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.09,
    shadowRadius: 6,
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
  addButton: {
    backgroundColor: '#3FE0E8',
    borderRadius: 22,
    paddingVertical: 14,
    alignItems: 'center',
    marginBottom: 18,
    elevation: 2,
  },
  addButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.3)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalContent: {
    backgroundColor: '#fff',
    borderRadius: 18,
    padding: 24,
    width: '85%',
    elevation: 5,
    shadowColor: '#3578C9',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.15,
    shadowRadius: 8,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#3578C9',
    marginBottom: 18,
    textAlign: 'center',
  },
  input: {
    borderWidth: 1,
    borderColor: '#e0eaf0',
    borderRadius: 10,
    padding: Platform.OS === 'ios' ? 14 : 10,
    marginBottom: 14,
    fontSize: 16,
  },
  modalActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 10,
  },
  modalButton: {
    backgroundColor: '#3FE0E8',
    borderRadius: 10,
    paddingVertical: 10,
    paddingHorizontal: 24,
    marginHorizontal: 4,
  },
  modalButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  itemRow: {
    flexDirection: 'column', // Changed to column for better spacing
    marginBottom: 14,
    paddingVertical: 10,
    minHeight: 48,
  },
  containerImage: {
    width: 120,
    height: 80,
    borderRadius: 10,
    marginBottom: 8,
    alignSelf: 'flex-start',
    backgroundColor: '#f1f1f1',
  },
  previewImage: {
    width: 64,
    height: 64,
    borderRadius: 8,
    marginRight: 10,
    backgroundColor: '#f1f1f1',
  },
  pickBtn: {
    marginLeft: 4,
  },
  itemActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  actionBtn: {
    backgroundColor: '#eaf6fa',
    borderRadius: 8,
    paddingVertical: 4,
    paddingHorizontal: 12,
    marginLeft: 6,
  },
  actionBtnText: {
    color: '#3578C9',
    fontWeight: 'bold',
    fontSize: 15,
  },
  sectionHeader: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#3578C9',
    marginBottom: 12,
    marginTop: 2,
    letterSpacing: 0.2,
  },
  fullButton: {
    flexDirection: 'row',
    backgroundColor: '#3FE0E8',
    borderRadius: 28,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
    elevation: 2,
    width: '100%',
    marginTop: 4,
    shadowColor: '#3FE0E8',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 8,
  },
  fullButtonText: {
    color: '#fff',
    fontSize: 18,
    fontWeight: 'bold',
    letterSpacing: 0.5,
  },
  iconBtn: {
    backgroundColor: '#eaf6fa',
    borderRadius: 16,
    padding: 6,
    marginLeft: 4,
    marginRight: 2,
    elevation: 1,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: undefined,
    minHeight: undefined,
    shadowColor: undefined,
    shadowOffset: undefined,
    shadowOpacity: undefined,
    shadowRadius: undefined,
  },
  damagedText: {
    color: '#ff3b30',
    fontWeight: 'bold',
  },
  logCard: {
    backgroundColor: '#f7fbfd',
    borderRadius: 16,
    padding: 16,
    marginBottom: 18,
    elevation: 1,
    shadowColor: '#3578C9',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.08,
    shadowRadius: 3,
  },
  logText: {
    fontSize: 14,
    color: '#888',
    marginBottom: 2,
  },
  typeText: {
    color: '#3578C9',
    fontWeight: 'bold',
    fontSize: 15,
    marginLeft: 4,
  },
  typeBtn: {
    backgroundColor: '#eaf6fa',
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 12,
    marginHorizontal: 2,
  },
  typeBtnActive: {
    backgroundColor: '#3FE0E8',
  },
  typeBtnText: {
    color: '#3578C9',
    fontWeight: 'bold',
    fontSize: 15,
  },
  actionRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 8,
    marginBottom: 8,
    gap: 8,
  },
  errorCard: {
    backgroundColor: '#ffebee',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    borderLeftWidth: 4,
    borderLeftColor: '#f44336',
  },
  errorText: {
    color: '#c62828',
    fontSize: 14,
    marginBottom: 8,
  },
  retryButton: {
    backgroundColor: '#f44336',
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 16,
    alignSelf: 'flex-start',
  },
  retryButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: 'bold',
  },
  loadingCard: {
    backgroundColor: '#e3f2fd',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    alignItems: 'center',
  },
  loadingText: {
    color: '#1976d2',
    fontSize: 16,
    fontWeight: 'bold',
  },
}); 