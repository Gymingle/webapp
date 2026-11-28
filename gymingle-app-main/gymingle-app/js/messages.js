// Messages page interactions
const messageList = document.getElementById('message-list');
const chatWindow = document.getElementById('chat-window');

if (messageList) {
  messageList.innerHTML = '<div class="card"><h2>No messages yet</h2><p>Start a conversation with your gym friends.</p></div>';
}

if (chatWindow) {
  chatWindow.innerHTML = '<div class="card"><h2>Chat window</h2><p>Select a conversation to view messages.</p></div>';
}
