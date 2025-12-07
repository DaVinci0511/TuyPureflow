import React, { useState, useEffect, useRef } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, Image, Alert, ActivityIndicator, Modal } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import * as FileSystem from 'expo-file-system/legacy';
import { API_BASE_URL } from '../config/api';

export default function CertificatesScreen({ navigation, route }) {
  const distributor = route?.params?.distributor;
  const backPressingRef = useRef(false);
  
  const handleBackPress = () => {
    if (backPressingRef.current) return;
    backPressingRef.current = true;
    navigation.goBack();
    setTimeout(() => { backPressingRef.current = false; }, 600);
  };

  const [certificates, setCertificates] = useState({});
  const [certificateTypes, setCertificateTypes] = useState([]);
  const [loading, setLoading] = useState(true);
  const [updating, setUpdating] = useState(false);
  const [selectedCert, setSelectedCert] = useState(null);
  const [previewVisible, setPreviewVisible] = useState(false);
  const [previewImage, setPreviewImage] = useState(null);

  // Icon mapping for certificate types
  const getCertificateIcon = (certificateName) => {
    const name = certificateName.toLowerCase();
    if (name.includes('mayor') || name.includes('business permit')) return '🏢';
    if (name.includes('sanitary')) return '🧼';
    if (name.includes('dti') || name.includes('sec')) return '📋';
    return '📄';
  };

  useEffect(() => {
    if (distributor?.distributor_id) {
      fetchCertificateTypes();
      fetchCertificates();
    } else {
      setLoading(false);
    }
  }, [distributor]);

  const fetchCertificateTypes = async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/get_certificate_types.php`);
      
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      
      const text = await response.text();
      if (!text || text.trim() === '') {
        throw new Error('Empty response from server');
      }
      
      const data = JSON.parse(text);
      
      if (data.success) {
        setCertificateTypes(data.certificate_types || []);
      } else {
        console.error('Error fetching certificate types:', data.error);
        Alert.alert('Error', data.error || 'Failed to fetch certificate types');
      }
    } catch (error) {
      console.error('Error fetching certificate types:', error);
      Alert.alert('Error', 'Failed to load certificate types. Please try again.');
    }
  };

  const fetchCertificates = async () => {
    try {
      setLoading(true);
      const response = await fetch(`${API_BASE_URL}/get_distributor_certificates.php?distributor_id=${distributor.distributor_id}`);
      const data = await response.json();
      
      if (data.success) {
        setCertificates(data.certificates || {});
      } else {
        Alert.alert('Error', data.error || 'Failed to fetch certificates');
      }
    } catch (error) {
      console.error('Error fetching certificates:', error);
      Alert.alert('Error', 'Network error. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  const pickImage = async (certificateTypeId) => {
    try {
      const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (status !== 'granted') {
        Alert.alert('Permission Required', 'Please grant permission to access your photos.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ImagePicker.MediaType?.Images || ImagePicker.MediaTypeOptions?.Images || 'images',
        allowsEditing: true,
        quality: 0.8,
        base64: false,
      });

      if (!result.canceled && result.assets[0]) {
        const asset = result.assets[0];
        const base64 = await FileSystem.readAsStringAsync(asset.uri, {
          encoding: FileSystem.EncodingType.Base64,
        });
        
        await updateCertificate(certificateTypeId, base64);
      }
    } catch (error) {
      console.error('Error picking image:', error);
      Alert.alert('Error', 'Failed to pick image. Please try again.');
    }
  };

  const updateCertificate = async (certificateTypeId, base64Data) => {
    try {
      setUpdating(true);
      const response = await fetch(`${API_BASE_URL}/update_distributor_certificate.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          distributor_id: distributor.distributor_id,
          certificate_type_id: certificateTypeId,
          certificate_data: base64Data,
        }),
      });

      const data = await response.json();
      
      if (data.success) {
        Alert.alert('Success', data.message || 'Certificate uploaded successfully!');
        fetchCertificates();
      } else {
        Alert.alert('Error', data.error || 'Failed to update certificate');
      }
    } catch (error) {
      console.error('Error updating certificate:', error);
      Alert.alert('Error', 'Network error. Please try again.');
    } finally {
      setUpdating(false);
    }
  };

  const viewCertificate = (certificateTypeId) => {
    const certData = certificates?.[certificateTypeId];
    if (!certData || !certData.image) {
      Alert.alert('No Certificate', 'This certificate has not been uploaded yet.');
      return;
    }
    
    setPreviewImage(`data:image/jpeg;base64,${certData.image}`);
    setPreviewVisible(true);
  };

  const getStatusColor = (status) => {
    switch (status) {
      case 'Approved':
        return '#2E7D32';
      case 'Rejected':
        return '#C62828';
      case 'Pending':
      default:
        return '#E65100';
    }
  };

  const getStatusBgColor = (status) => {
    switch (status) {
      case 'Approved':
        return '#E8F5E9';
      case 'Rejected':
        return '#FFEBEE';
      case 'Pending':
      default:
        return '#FFF3E0';
    }
  };

  const renderCertificateCard = (certType) => {
    const certData = certificates?.[certType.certificate_type_id];
    const hasCertificate = certData && certData.image;
    const status = certData?.status || 'Not Uploaded';
    const remarks = certData?.remarks;
    const uploadedAt = certData?.uploaded_at;
    
    return (
      <View key={certType.certificate_type_id} style={styles.certCard}>
        <View style={styles.certHeader}>
          <Text style={styles.certIcon}>{getCertificateIcon(certType.certificate_name)}</Text>
          <Text style={styles.certLabel}>{certType.certificate_name}</Text>
        </View>
        
        <View style={styles.certStatus}>
          <View style={[styles.statusBadge, { backgroundColor: getStatusBgColor(status) }]}>
            <Text style={[styles.statusText, { color: getStatusColor(status) }]}>
              {status === 'Not Uploaded' ? '⚠ Not Uploaded' : 
               status === 'Approved' ? '✓ Approved' : 
               status === 'Rejected' ? '✗ Rejected' : 
               '⏳ Pending'}
            </Text>
          </View>
        </View>

        {remarks && (
          <View style={styles.remarksContainer}>
            <Text style={styles.remarksLabel}>Remarks:</Text>
            <Text style={styles.remarksText}>{remarks}</Text>
          </View>
        )}

        {uploadedAt && (
          <Text style={styles.uploadedDate}>
            Uploaded: {new Date(uploadedAt).toLocaleDateString('en-US', { 
              year: 'numeric', 
              month: 'short', 
              day: 'numeric' 
            })}
          </Text>
        )}

        <View style={styles.certActions}>
          {hasCertificate && (
            <TouchableOpacity 
              style={[styles.actionButton, styles.viewButton]} 
              onPress={() => viewCertificate(certType.certificate_type_id)}
            >
              <Ionicons name="eye-outline" size={18} color="#fff" />
              <Text style={styles.actionButtonText}>View</Text>
            </TouchableOpacity>
          )}
          <TouchableOpacity 
            style={[styles.actionButton, styles.updateButton]} 
            onPress={() => pickImage(certType.certificate_type_id)}
            disabled={updating}
          >
            <Ionicons name={hasCertificate ? "create-outline" : "add-outline"} size={18} color="#fff" />
            <Text style={styles.actionButtonText}>
              {hasCertificate ? 'Update' : 'Upload'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  if (loading) {
    return (
      <View style={styles.container}>
        <LinearGradient colors={["#3FE0E8", "#3578C9"]} style={styles.header}>
          <TouchableOpacity onPress={handleBackPress} style={styles.backButton}>
            <Ionicons name="arrow-back" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Certificates</Text>
        </LinearGradient>
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color="#3FE0E8" />
          <Text style={styles.loadingText}>Loading certificates...</Text>
        </View>
      </View>
    );
  }

  if (!distributor?.distributor_id) {
    return (
      <View style={styles.container}>
        <LinearGradient colors={["#3FE0E8", "#3578C9"]} style={styles.header}>
          <TouchableOpacity onPress={handleBackPress} style={styles.backButton}>
            <Ionicons name="arrow-back" size={24} color="#fff" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>Certificates</Text>
        </LinearGradient>
        <View style={styles.errorContainer}>
          <Text style={styles.errorText}>Distributor information is missing. Please log in again.</Text>
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <LinearGradient colors={["#3FE0E8", "#3578C9"]} style={styles.header}>
        <TouchableOpacity onPress={handleBackPress} style={styles.backButton}>
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Certificates</Text>
      </LinearGradient>

      <ScrollView style={styles.content} showsVerticalScrollIndicator={false}>
        <View style={styles.infoCard}>
          <Ionicons name="information-circle-outline" size={20} color="#3578C9" />
          <Text style={styles.infoText}>
            Manage your business certificates here. You can view and update each certificate as needed.
          </Text>
        </View>

        {certificateTypes.length > 0 ? (
          certificateTypes.map(certType => renderCertificateCard(certType))
        ) : (
          <View style={styles.emptyContainer}>
            <Text style={styles.emptyText}>No certificate types available.</Text>
          </View>
        )}
      </ScrollView>

      {/* Image Preview Modal */}
      <Modal
        visible={previewVisible}
        transparent={true}
        animationType="fade"
        onRequestClose={() => setPreviewVisible(false)}
      >
        <View style={styles.modalContainer}>
          <View style={styles.modalHeader}>
            <Text style={styles.modalTitle}>Certificate Preview</Text>
            <TouchableOpacity onPress={() => setPreviewVisible(false)}>
              <Ionicons name="close" size={28} color="#fff" />
            </TouchableOpacity>
          </View>
          <ScrollView 
            style={styles.modalContent}
            maximumZoomScale={3}
            minimumZoomScale={1}
            showsVerticalScrollIndicator={true}
            showsHorizontalScrollIndicator={true}
          >
            <Image 
              source={{ uri: previewImage }} 
              style={styles.previewImage}
              resizeMode="contain"
            />
          </ScrollView>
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
    flexDirection: 'row',
    alignItems: 'center',
  },
  backButton: {
    marginRight: 16,
  },
  headerTitle: {
    fontSize: 24,
    fontWeight: 'bold',
    color: '#fff',
  },
  content: {
    flex: 1,
    padding: 16,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  loadingText: {
    marginTop: 12,
    fontSize: 16,
    color: '#666',
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  errorText: {
    fontSize: 16,
    color: '#666',
    textAlign: 'center',
  },
  infoCard: {
    backgroundColor: '#E3F2FD',
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
    flexDirection: 'row',
    alignItems: 'flex-start',
  },
  infoText: {
    flex: 1,
    marginLeft: 12,
    fontSize: 14,
    color: '#1976D2',
    lineHeight: 20,
  },
  certCard: {
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  certHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 12,
  },
  certIcon: {
    fontSize: 24,
    marginRight: 12,
  },
  certLabel: {
    flex: 1,
    fontSize: 16,
    fontWeight: '600',
    color: '#222',
  },
  certStatus: {
    marginBottom: 16,
  },
  statusBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
  },
  remarksContainer: {
    marginTop: 12,
    marginBottom: 12,
    padding: 12,
    backgroundColor: '#F5F5F5',
    borderRadius: 8,
  },
  remarksLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: '#666',
    marginBottom: 4,
  },
  remarksText: {
    fontSize: 13,
    color: '#222',
    lineHeight: 18,
  },
  uploadedDate: {
    fontSize: 11,
    color: '#999',
    marginBottom: 12,
    fontStyle: 'italic',
  },
  emptyContainer: {
    padding: 40,
    alignItems: 'center',
  },
  emptyText: {
    fontSize: 16,
    color: '#999',
  },
  statusText: {
    fontSize: 12,
    fontWeight: '600',
  },
  certActions: {
    flexDirection: 'row',
    gap: 12,
  },
  actionButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 8,
    gap: 6,
  },
  viewButton: {
    backgroundColor: '#3578C9',
  },
  updateButton: {
    backgroundColor: '#3FE0E8',
  },
  actionButtonText: {
    color: '#fff',
    fontSize: 14,
    fontWeight: '600',
  },
  modalContainer: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.95)',
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 20,
    paddingTop: 50,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#fff',
  },
  modalContent: {
    flex: 1,
  },
  previewImage: {
    width: '100%',
    height: '100%',
    minHeight: 400,
  },
});

