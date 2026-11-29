/* DukaanSathi frontend: dashboard, manual transactions and browser voice controls. */
const $ = (selector) => document.querySelector(selector);
const rupees = (value) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(value || 0));
const labels = { sale: 'Sale', expense: 'Expense', credit: 'Udhaar' };
let latestDashboard = null;
let pendingVoiceCommand = null;

function showToast(message) {
  const toast = $('#toast');
  toast.textContent = message;
  toast.classList.add('show');
  window.setTimeout(() => toast.classList.remove('show'), 2600);
}

function speak(message) {
  if (!('speechSynthesis' in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(message);
  utterance.lang = 'hi-IN';
  utterance.rate = 0.92;
  window.speechSynthesis.speak(utterance);
}

async function api(url, options = {}) {
  const response = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
    ...options
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Something went wrong.');
  return data;
}

function renderTransactions(items) {
  const body = $('#transactionRows');
  if (!items.length) {
    body.innerHTML = '<tr><td colspan="4" class="empty-row">No transactions yet. Add your first one.</td></tr>';
    return;
  }
  body.innerHTML = items.map((item) => {
    const detail = [item.person, item.note].filter(Boolean).join(' · ') || '—';
    return `<tr><td><span class="type-tag ${item.kind}">${labels[item.kind]}</span></td><td>${escapeHtml(detail)}</td><td class="amount">${rupees(item.amount)}</td><td><button class="delete-button" data-delete="${item.id}" aria-label="Delete transaction">×</button></td></tr>`;
  }).join('');
}

function renderProducts(items) {
  const list = $('#productList');
  if (!items.length) {
    list.innerHTML = '<p class="muted">No products added yet. Add your first stock item.</p>';
    return;
  }
  list.innerHTML = items.map((item) => `<div class="product-row"><strong>${escapeHtml(item.name)}</strong><span class="stock-count">${item.quantity} in stock</span></div>`).join('');
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  })[character]);
}

function renderDashboard(data) {
  latestDashboard = data;
  $('#salesValue').textContent = rupees(data.sales);
  $('#expensesValue').textContent = rupees(data.expenses);
  $('#creditValue').textContent = rupees(data.credit);
  $('#netValue').textContent = rupees(data.net);
  renderTransactions(data.recent);
  renderProducts(data.products);
}

async function refreshDashboard() {
  try {
    renderDashboard(await api('/api/dashboard'));
  } catch (error) {
    showToast(error.message);
  }
}

function togglePersonField() {
  $('#personGroup').classList.toggle('hidden', $('#kind').value !== 'credit');
}

async function saveTransaction(transaction, announce = true) {
  const result = await api('/api/transactions', {
    method: 'POST', body: JSON.stringify(transaction)
  });
  renderDashboard(result.dashboard);
  if (announce) {
    showToast(result.message);
    speak(result.message === 'Transaction saved.' ? 'Aapki entry save ho gayi.' : result.message);
  }
  return result;
}

$('#transactionForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  const transaction = {
    kind: $('#kind').value,
    amount: $('#amount').value,
    person: $('#person').value.trim(),
    note: $('#note').value.trim()
  };
  $('#formMessage').textContent = '';
  try {
    await saveTransaction(transaction);
    $('#transactionForm').reset();
    togglePersonField();
    $('#formMessage').textContent = 'Saved successfully.';
  } catch (error) {
    $('#formMessage').textContent = error.message;
  }
});

$('#kind').addEventListener('change', togglePersonField);
$('#refreshButton').addEventListener('click', refreshDashboard);
$('#transactionRows').addEventListener('click', async (event) => {
  const button = event.target.closest('[data-delete]');
  if (!button) return;
  if (!window.confirm('Delete this transaction?')) return;
  try {
    const result = await api(`/api/transactions/${button.dataset.delete}`, { method: 'DELETE' });
    renderDashboard(result.dashboard);
    showToast('Transaction deleted.');
  } catch (error) { showToast(error.message); }
});

$('#productForm').addEventListener('submit', async (event) => {
  event.preventDefault();
  try {
    const result = await api('/api/products', {
      method: 'POST', body: JSON.stringify({ name: $('#productName').value, quantity: $('#quantity').value })
    });
    renderDashboard(result.dashboard);
    $('#productForm').reset();
    showToast(result.message);
    speak(result.message);
  } catch (error) { showToast(error.message); }
});
function parseVoiceCommand(rawText) {
  const text = rawText.toLowerCase().replace(/,/g, '').trim();

  // Inventory command
  const stockMatch = rawText.match(
    /^\s*(.+?)\s+ka\s+stock\s+(\d+)\b/i
  );

  if (stockMatch) {
    return {
      kind: 'product',
      productName: stockMatch[1].trim(),
      quantity: Number(stockMatch[2]),
      note: 'Updated by voice'
    };
  }

  // Existing transaction commands
  const amountMatch = text.match(/(?:₹|rs\.?\s*)?(\d+(?:\.\d+)?)/i);

  if (!amountMatch) {
    return { error: 'I could not find an amount. Please say the amount clearly.' };
  }

  const amount = Number(amountMatch[1]);

  if (!Number.isFinite(amount) || amount <= 0) {
    return { error: 'Please say a valid amount greater than zero.' };
  }

  let kind = null;

  if (/udhaar|उधार|credit|borrow|lent|liya|liye|diye/.test(text)) kind = 'credit';
  else if (/kharcha|खर्च|expense|spent|cost/.test(text)) kind = 'expense';
  else if (/sale|bikri|बेच| बिक्री|sold|rupaye ki sale/.test(text)) kind = 'sale';

  if (!kind) {
    return { error: 'Please mention sale, expense, udhaar or stock in your command.' };
  }

  let person = '';

  const hinglishName = rawText.match(/^\s*([A-Za-z][A-Za-z .'-]{1,30}?)\s+ne\b/i);
  const personMatch = rawText.match(/(?:to|for)\s+([A-Za-z][A-Za-z ]{1,30}?)(?:\s+(?:udhaar|₹|\d)|$)/i);

  if (kind === 'credit' && hinglishName) person = hinglishName[1].trim();
  else if (kind === 'credit' && personMatch) person = personMatch[1].trim();

  if (kind === 'credit' && !person) {
    const hindiName = rawText.match(/^\s*([\u0900-\u097F]{2,15})\s+ने/);
    if (hindiName) person = hindiName[1];
  }

  return {
    kind,
    amount,
    person,
    note: 'Added by voice',
    needsName: kind === 'credit' && !person
  };
}

$('#processVoice').addEventListener('click', () => {
  const text = $('#voiceText').value.trim();
  if (!text) { showToast('Speak or type a command first.'); return; }
  const parsed = parseVoiceCommand(text);
  if (parsed.error) {
    $('#voicePreview').textContent = parsed.error;
    speak(parsed.error);
    return;
  }
  if (parsed.needsName) {
    $('#voicePreview').textContent = `I heard ${rupees(parsed.amount)} of udhaar, but need the customer's name. Enter it in the quick-entry form.`;
    $('#kind').value = 'credit'; $('#amount').value = parsed.amount; togglePersonField(); $('#person').focus();
    return;
  }
  pendingVoiceCommand = parsed;
 const summary = parsed.kind === 'product'
  ? `Stock update · ${parsed.productName} · ${parsed.quantity} units`
  : `${labels[parsed.kind]} · ${rupees(parsed.amount)}${parsed.person ? ` · ${parsed.person}` : ''}`;
  $('#voicePreview').innerHTML = `<strong>Confirm this entry:</strong> ${escapeHtml(summary)} <button class="button button-primary" id="confirmVoice" type="button">Confirm & save</button> <button class="button button-quiet" id="cancelVoice" type="button">Cancel</button>`;
  speak(`I heard ${parsed.kind} ${parsed.amount} rupees. Please confirm on screen.`);
});

$('#voicePreview').addEventListener('click', async (event) => {
  if (event.target.id === 'cancelVoice') {
    pendingVoiceCommand = null;
    $('#voicePreview').textContent = 'Cancelled. Nothing was saved.';
    return;
  }
  if (event.target.id !== 'confirmVoice' || !pendingVoiceCommand) return;
  try {
    if (pendingVoiceCommand.kind === 'product') {
  await api('/api/products', {
    method: 'POST',
    body: JSON.stringify({
      name: pendingVoiceCommand.productName,
      quantity: pendingVoiceCommand.quantity
    })
  });
  await refreshDashboard();
} else {
  await saveTransaction(pendingVoiceCommand);
}
    $('#voicePreview').textContent = 'Confirmed and saved. You can give another command.';
    $('#voiceText').value = '';
    pendingVoiceCommand = null;
  } catch (error) { showToast(error.message); }
});

$('#clearVoice').addEventListener('click', () => {
  $('#voiceText').value = '';
  $('#voicePreview').textContent = 'Try: “Aaj 500 ki sale hui” or “Ramesh ne 200 rupaye udhaar liye”.';
  pendingVoiceCommand = null;
});

function startVoiceRecognition() {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SpeechRecognition) {
    $('#micStatus').textContent = 'Voice input unavailable in this browser';
    showToast('Try Chrome, or type your command below.');
    return;
  }
  const recognition = new SpeechRecognition();
  recognition.lang = 'en-IN';
  recognition.interimResults = false;
  recognition.maxAlternatives = 1;
  const button = $('#micButton');
  button.classList.add('listening');
  $('#micStatus').textContent = 'Listening…';
 recognition.onresult = (event) => {
  const transcript = event.results[0][0].transcript;

  console.log('Recognized speech:', transcript);

  $('#voiceText').value = transcript;
  $('#micStatus').textContent = 'Speech captured successfully!';
  $('#voicePreview').textContent =
    `Recognized: ${transcript}. Choose Understand command.`;
};
 recognition.onerror = (event) => {
  $('#micStatus').textContent = `Microphone error: ${event.error}`;
  showToast(`Voice input error: ${event.error}`);
  console.log('Speech recognition error:', event.error);
};
  recognition.onend = () => {
  button.classList.remove('listening');

  if ($('#micStatus').textContent === 'Listening…') {
    $('#micStatus').textContent =
      'Listening ended without capturing speech. Please try again.';
  }
};
  try { recognition.start(); } catch (_error) {
    button.classList.remove('listening');
    $('#micStatus').textContent = 'Please try again.';
  }
}

$('#micButton').addEventListener('click', startVoiceRecognition);
$('#todayLabel').textContent = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date());
refreshDashboard();
