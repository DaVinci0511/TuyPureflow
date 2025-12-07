import React, { useState, useEffect, useCallback, useRef } from 'react';
import { View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, ActivityIndicator, FlatList, Alert } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { API_BASE_URL } from '../config/api';
import { useFocusEffect } from '@react-navigation/native';

console.log('MessagesScreen rendered');

export default function MessagesScreen({ navigation, route }) {
  const backPressingRef = useRef(false);
  const handleBackPress = () => {
    if (backPressingRef.current) return;
    backPressingRef.current = true;
    navigation.goBack();
    setTimeout(() => { backPressingRef.current = false; }, 600);
  };
  const distributor = route?.params?.distributor;
  const [conversations, setConversations] = useState([]);
  const [selectedConsumer, setSelectedConsumer] = useState(null);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [messageText, setMessageText] = useState('');
  const [sending, setSending] = useState(false);
  const [selectedMessageId, setSelectedMessageId] = useState(null);

  const fetchConversations = useCallback(() => {
    console.log('fetchConversations called, distributor:', distributor);
    if (!distributor?.distributor_id) {
      console.log('No distributor_id, returning early');
      setConversations([]);
      return;
    }
    const url = `${API_BASE_URL}/get_distributor_conversations.php?distributor_id=${distributor.distributor_id}`;
    console.log('Fetching conversations from:', url);
    fetch(url)
      .then(res => {
        if (!res.ok) {
          throw new Error(`HTTP error! status: ${res.status}`);
        }
        return res.json();
      })
      .then(data => {
        console.log('Fetched conversations:', data);
        if (data.success && Array.isArray(data.consumers)) {
          // Normalize consumer data
          const normalizedConsumers = data.consumers.map(consumer => ({
            consumer_id: consumer.consumer_id,
            full_name: consumer.full_name || consumer.name || '',
            name: consumer.name || consumer.full_name || '',
            email: consumer.email || ''
          }));
          setConversations(normalizedConsumers);
        } else {
          setConversations([]);
        }
      })
      .catch(err => {
        console.error('Error fetching conversations:', err);
        setConversations([]);
      });
  }, [distributor]);

  useEffect(() => {
    console.log('useEffect called, distributor:', distributor);
    fetchConversations();
  }, [fetchConversations]);

  useFocusEffect(
    useCallback(() => {
      console.log('useFocusEffect called, distributor:', distributor);
      fetchConversations();
    }, [fetchConversations])
  );

  useEffect(() => {
    if (!selectedConsumer || !distributor?.distributor_id) return;
    setLoading(true);
    fetch(`${API_BASE_URL}/get_messages.php?consumer_id=${selectedConsumer.consumer_id}&distributor_id=${distributor.distributor_id}`)
      .then(res => {
        if (!res.ok) {
          throw new Error(`HTTP error! status: ${res.status}`);
        }
        return res.json();
      })
      .then(data => {
        console.log('Fetched messages:', data);
        if (data.success && Array.isArray(data.messages)) {
          // Ensure all messages have required fields
          // Backend returns message_id mapped to id, and sender_type mapped to sender
          const normalizedMessages = data.messages.map(msg => ({
            id: msg.id || msg.message_id,
            message_id: msg.message_id || msg.id,
            message: msg.message || '',
            sender: msg.sender || msg.sender_type || 'consumer', // Use sender_type if sender not mapped
            sender_type: msg.sender_type || msg.sender || 'consumer',
            sent_at: msg.sent_at || new Date().toISOString()
          }));
          setMessages(normalizedMessages);
        } else {
          setMessages([]);
        }
        setLoading(false);
      })
      .catch(err => {
        console.error('Error fetching messages:', err);
        setMessages([]);
        setLoading(false);
      });
  }, [selectedConsumer, distributor]);

  const handleSendMessage = async () => {
    if (!selectedConsumer || !messageText.trim() || !distributor?.distributor_id) {
      Alert.alert('Error', 'Please select a conversation and enter a message');
      return;
    }
    setSending(true);
    try {
      const res = await fetch(`${API_BASE_URL}/send_message.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          consumer_id: selectedConsumer.consumer_id,
          distributor_id: distributor.distributor_id,
          message: messageText.trim(),
          sender: 'distributor',
        }),
      });
      
      const responseText = await res.text();
      let data;
      try {
        data = JSON.parse(responseText);
      } catch (parseError) {
        console.error('Failed to parse response:', responseText);
        Alert.alert('Error', 'Invalid response from server');
        setSending(false);
        return;
      }
      
      if (data.success) {
        // Refresh messages
        const messagesRes = await fetch(`${API_BASE_URL}/get_messages.php?consumer_id=${selectedConsumer.consumer_id}&distributor_id=${distributor.distributor_id}`);
        const messagesData = await messagesRes.json();
        if (messagesData.success && Array.isArray(messagesData.messages)) {
          const normalizedMessages = messagesData.messages.map(msg => ({
            id: msg.id || msg.message_id,
            message_id: msg.message_id || msg.id,
            message: msg.message || '',
            sender: msg.sender || msg.sender_type || 'consumer',
            sender_type: msg.sender_type || msg.sender || 'consumer',
            sent_at: msg.sent_at || new Date().toISOString()
          }));
          setMessages(normalizedMessages);
        }
        setMessageText('');
        fetchConversations();
      } else {
        Alert.alert('Error', data.message || 'Failed to send message');
      }
    } catch (e) {
      console.error('Send message error:', e);
      Alert.alert('Error', 'Network error: ' + e.message);
    }
    setSending(false);
  };

  const deleteMessage = async (messageId) => {
    if (!distributor?.distributor_id) {
      Alert.alert('Error', 'Distributor information missing');
      return;
    }
    try {
      const response = await fetch(`${API_BASE_URL}/delete_message.php`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message_id: messageId, // Use the id (which is mapped from message_id)
          distributor_id: distributor.distributor_id
        })
      });
      
      const responseText = await response.text();
      let data;
      try {
        data = JSON.parse(responseText);
      } catch (parseError) {
        console.error('Failed to parse response:', responseText);
        Alert.alert('Error', 'Invalid response from server');
        return;
      }
      
      if (data.success) {
        // Remove the message from local state using id
        setMessages(prevMessages => prevMessages.filter(msg => msg.id !== messageId && msg.message_id !== messageId));
        setSelectedMessageId(null);
        // Refresh messages to ensure consistency
        if (selectedConsumer) {
          const messagesRes = await fetch(`${API_BASE_URL}/get_messages.php?consumer_id=${selectedConsumer.consumer_id}&distributor_id=${distributor.distributor_id}`);
          const messagesData = await messagesRes.json();
          if (messagesData.success && Array.isArray(messagesData.messages)) {
            const normalizedMessages = messagesData.messages.map(msg => ({
              id: msg.id || msg.message_id,
              message_id: msg.message_id || msg.id,
              message: msg.message || '',
              sender: msg.sender || msg.sender_type || 'consumer',
              sender_type: msg.sender_type || msg.sender || 'consumer',
              sent_at: msg.sent_at || new Date().toISOString()
            }));
            setMessages(normalizedMessages);
          }
        }
      } else {
        Alert.alert('Error', data.message || 'Failed to delete message');
      }
    } catch (error) {
      console.error('Error deleting message:', error);
      Alert.alert('Error', 'Network error: ' + error.message);
    }
  };

  const handleMessageLongPress = (message) => {
    // Only allow deletion of messages sent by the distributor
    if (message.sender === 'distributor') {
      setSelectedMessageId(message.id);
      Alert.alert(
        'Delete Message',
        'Are you sure you want to delete this message?',
        [
          { text: 'Cancel', style: 'cancel' },
          { 
            text: 'Delete', 
            style: 'destructive',
            onPress: () => deleteMessage(message.id)
          }
        ]
      );
    }
  };

  return (
    <View style={styles.container}>
      <LinearGradient colors={["#3FE0E8", "#3578C9"]} style={styles.header}>
        <TouchableOpacity onPress={handleBackPress} style={{ padding: 6 }}>
          <Ionicons name="arrow-back" size={24} color="#fff" />
        </TouchableOpacity>
        <Text style={styles.headerTitle}>Messages</Text>
      </LinearGradient>
      <View style={styles.contentRow}>
        <View style={styles.convoList}>
          <Text style={styles.sectionTitle}>Conversations</Text>
          <ScrollView>
            {(!conversations || conversations.length === 0) && <Text style={{ color: '#888', marginTop: 10 }}>No conversations yet.</Text>}
            {conversations && conversations.map(consumer => (
              <TouchableOpacity
                key={String(consumer.consumer_id)}
                style={[
                  styles.convoItem,
                  String(selectedConsumer?.consumer_id) === String(consumer.consumer_id) && styles.convoItemSelected
                ]}
                onPress={() => setSelectedConsumer(consumer)}
              >
                <Text style={styles.convoName}>{consumer.full_name || consumer.name}</Text>
                <Text style={styles.convoEmail}>{consumer.email}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
        <View style={styles.chatArea}>
          {selectedConsumer ? (
            <>
              <Text style={styles.chatTitle}>Chat with {selectedConsumer.full_name || selectedConsumer.name}</Text>
              {loading ? (
                <ActivityIndicator size="large" color="#3578C9" />
              ) : (
                <FlatList
                  data={messages}
                  keyExtractor={item => String(item.id || item.message_id)}
                  renderItem={({ item }) => {
                    const isDistributor = item.sender === 'distributor' || item.sender_type === 'distributor';
                    const sentAt = item.sent_at ? new Date(item.sent_at).toLocaleString() : '';
                    const messageId = item.id || item.message_id;
                    return (
                      <TouchableOpacity
                        style={[
                          styles.bubble, 
                          isDistributor ? styles.bubbleRight : styles.bubbleLeft,
                          selectedMessageId === messageId ? styles.selectedMessage : null
                        ]}
                        onLongPress={() => handleMessageLongPress(item)}
                        activeOpacity={0.7}
                      >
                        <Text style={styles.bubbleText}>{item.message || ''}</Text>
                        {sentAt ? <Text style={styles.bubbleTime}>{sentAt}</Text> : null}
                      </TouchableOpacity>
                    );
                  }}
                  contentContainerStyle={{ paddingVertical: 10 }}
                  inverted={false}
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
                <TouchableOpacity style={styles.sendBtn} onPress={handleSendMessage} disabled={sending || !messageText.trim()}>
                  <Text style={styles.sendBtnText}>{sending ? '...' : 'Send'}</Text>
                </TouchableOpacity>
              </View>
            </>
          ) : (
            <Text style={{ color: '#888', marginTop: 30, textAlign: 'center' }}>Select a conversation to view messages.</Text>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#f4f7fb' },
  header: { paddingTop: 50, paddingBottom: 20, paddingHorizontal: 20 },
  headerTitle: { fontSize: 24, fontWeight: 'bold', color: '#fff' },
  contentRow: { flex: 1, flexDirection: 'row' },
  convoList: { width: 180, backgroundColor: '#fff', borderRightWidth: 1, borderRightColor: '#e0eaf0', padding: 10 },
  sectionTitle: { fontSize: 16, fontWeight: 'bold', color: '#3578C9', marginBottom: 10 },
  convoItem: { paddingVertical: 12, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: '#f0f0f0' },
  convoItemSelected: { backgroundColor: '#eaf6fa' },
  convoName: { fontSize: 15, fontWeight: 'bold', color: '#3578C9' },
  convoEmail: { fontSize: 13, color: '#888' },
  chatArea: { flex: 1, padding: 15 },
  chatTitle: { fontSize: 17, fontWeight: 'bold', color: '#3578C9', marginBottom: 10 },
  bubble: { maxWidth: '80%', padding: 10, borderRadius: 10, marginBottom: 8 },
  bubbleLeft: { backgroundColor: '#e0e0e0', alignSelf: 'flex-start' },
  bubbleRight: { backgroundColor: '#3FE0E8', alignSelf: 'flex-end' },
  bubbleText: { color: '#222' },
  bubbleTime: { fontSize: 12, color: '#888', marginTop: 5, alignSelf: 'flex-end' },
  inputRow: { flexDirection: 'row', alignItems: 'center', marginTop: 10 },
  input: { flex: 1, backgroundColor: '#f4f7fb', borderRadius: 20, paddingVertical: 10, paddingHorizontal: 15, fontSize: 16, color: '#222', borderWidth: 1, borderColor: '#e0e0e0', marginRight: 10 },
  sendBtn: { backgroundColor: '#3578C9', borderRadius: 20, paddingVertical: 10, paddingHorizontal: 18 },
  sendBtnText: { color: '#fff', fontWeight: 'bold', fontSize: 15 },
  selectedMessage: {
    opacity: 0.7,
    borderWidth: 2,
    borderColor: '#ff4444',
  },
}); 