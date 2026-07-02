// Pulse Issues Feed Controller with left Environment Sidebar & Settings

const state = {
  filters: {
    environment: '', // Selected in sidebar
    serviceName: '',
    severity: '',
    status: '',
    searchText: '',
  },
  pagination: {
    limit: 10,
    offset: 0,
    currentPage: 1,
  },
  settings: {}, // Holds environment settings fetched from server
};

document.addEventListener('DOMContentLoaded', () => {
  lucide.createIcons();

  initApp();
  setupEventListeners();
});

async function initApp() {
  await fetchSettings();
  await fetchMetadata();
  await loadIncidentsData();
}

async function loadIncidentsData(silent = false) {
  try {
    if (!silent) {
      showLoadingState();
    }
    
    const results = await fetchIncidents();
    renderIncidents(results);
    
    if (document.getElementById('simulation-drawer').style.display !== 'none') {
      await fetchSimulationLogs();
    }
  } catch (error) {
    console.error('Error loading incidents:', error);
    showErrorState();
  }
}

// Fetch Settings from API
async function fetchSettings() {
  try {
    const res = await fetch('/api/settings');
    state.settings = await res.json();
    updateAlertSettingsBox(); // Update inputs for currently selected environment
  } catch (error) {
    console.error('Error loading environment settings:', error);
  }
}

// Update settings values displayed in sidebar box
function updateAlertSettingsBox() {
  const env = state.filters.environment;
  const settingsBox = document.getElementById('alert-settings-box');
  
  if (!env) {
    settingsBox.style.display = 'none'; // Hide if "All Environments" is selected
    return;
  }
  
  settingsBox.style.display = 'block';
  
  // Format title (e.g. "PRODUCTION ALERTS")
  const title = document.getElementById('settings-env-title');
  title.textContent = `${env} ALERTS`;
  
  // Load settings values
  const config = state.settings[env] || { notificationsEnabled: false, customMessage: '' };
  
  document.getElementById('settings-notifications-enabled').checked = config.notificationsEnabled;
  document.getElementById('settings-custom-prefix').value = config.customMessage || '';
}

// Save Settings to API
async function saveAlertSettings() {
  const env = state.filters.environment;
  if (!env) return;
  
  const enabled = document.getElementById('settings-notifications-enabled').checked;
  const prefix = document.getElementById('settings-custom-prefix').value;
  
  const payload = {
    [env]: {
      notificationsEnabled: enabled,
      customMessage: prefix
    }
  };
  
  try {
    const btn = document.getElementById('btn-save-settings');
    btn.disabled = true;
    btn.textContent = 'Saving...';
    
    const res = await fetch('/api/settings', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    
    if (!res.ok) throw new Error('Server rejected settings save');
    
    const data = await res.json();
    state.settings = data.settings;
    
    // Brief visual feedback
    btn.textContent = 'Saved!';
    setTimeout(() => {
      btn.disabled = false;
      btn.textContent = 'Save Config';
    }, 1000);
  } catch (error) {
    alert(`Failed to save settings: ${error.message}`);
    document.getElementById('btn-save-settings').disabled = false;
    document.getElementById('btn-save-settings').textContent = 'Save Config';
  }
}

async function fetchMetadata() {
  try {
    const res = await fetch('/api/incidents/metadata');
    const data = await res.json();
    
    const serviceSelect = document.getElementById('filter-service');
    const selectedService = serviceSelect.value;
    
    serviceSelect.innerHTML = '<option value="">All Services</option>';
    data.services.forEach(service => {
      const option = document.createElement('option');
      option.value = service;
      option.textContent = service;
      serviceSelect.appendChild(option);
    });
    serviceSelect.value = selectedService;
  } catch (error) {
    console.error('Error fetching services metadata:', error);
  }
}

async function fetchIncidents() {
  const { environment, serviceName, severity, status, searchText } = state.filters;
  const { limit, offset } = state.pagination;
  
  const params = new URLSearchParams({ limit, offset });
  
  if (environment) params.append('environment', environment);
  if (serviceName) params.append('serviceName', serviceName);
  if (severity) params.append('severity', severity);
  if (status) params.append('status', status);
  if (searchText) params.append('searchText', searchText);
  
  const res = await fetch(`/api/incidents?${params.toString()}`);
  return await res.json();
}

function renderIncidents(data) {
  const container = document.getElementById('incidents-list');
  const countText = document.getElementById('results-count-text');
  
  if (data.total === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <i data-lucide="shield-check" style="width: 48px; height: 48px; color: var(--status-resolved);"></i>
        <h3>No Incidents Found</h3>
        <p>There are no incidents matching your sidebar selections and filters.</p>
      </div>
    `;
    lucide.createIcons();
    countText.textContent = 'Showing 0 incidents';
    document.getElementById('pagination').style.display = 'none';
    return;
  }
  
  countText.textContent = `Showing ${data.items.length} of ${data.total} incidents`;
  container.innerHTML = '';
  
  data.items.forEach(incident => {
    const card = document.createElement('div');
    card.className = `incident-card ${incident.severity}`;
    
    const envClass = incident.environment.toLowerCase();
    
    const exceptionHtml = incident.exception 
      ? `
        <div class="collapsible-wrapper">
          <button class="collapsible-trigger" onclick="toggleCollapsible(this)">
            <i data-lucide="chevron-right"></i>
            <span>View Stack Trace</span>
          </button>
          <pre class="collapsible-content">${escapeHTML(incident.exception)}</pre>
        </div>
      `
      : '';
      
    const hasInfo = incident.info && (typeof incident.info !== 'object' || Object.keys(incident.info).length > 0);
    const infoHtml = hasInfo
      ? `
        <div class="collapsible-wrapper">
          <button class="collapsible-trigger" onclick="toggleCollapsible(this)">
            <i data-lucide="chevron-right"></i>
            <span>View Details</span>
          </button>
          <pre class="collapsible-content info-content">${escapeHTML(typeof incident.info === 'object' ? JSON.stringify(incident.info, null, 2) : String(incident.info))}</pre>
        </div>
      `
      : '';

    const notesHtml = incident.notes
      ? `
        <div class="notes-content-box" style="display: block;">
          <h4>Resolution Note</h4>
          <p>${escapeHTML(incident.notes)}</p>
        </div>
      `
      : '';
      
    let actionButtons = '';
    if (incident.status === 'Open') {
      actionButtons = `
        <button class="btn btn-secondary btn-sm" onclick="openStatusModal(${incident.id}, 'Acknowledged')">
          <i data-lucide="check"></i> Acknowledge
        </button>
        <button class="btn btn-primary btn-sm" onclick="openStatusModal(${incident.id}, 'Resolved')">
          <i data-lucide="check-circle-2"></i> Resolve
        </button>
      `;
    } else if (incident.status === 'Acknowledged') {
      actionButtons = `
        <button class="btn btn-primary btn-sm" onclick="openStatusModal(${incident.id}, 'Resolved')">
          <i data-lucide="check-circle-2"></i> Resolve
        </button>
      `;
    } else {
      actionButtons = `
        <button class="btn btn-secondary btn-sm" onclick="openStatusModal(${incident.id}, 'Open')">
          Reopen
        </button>
      `;
    }

    card.innerHTML = `
      <div class="incident-meta-row">
        <div class="meta-left">
          ${incident.incidentKey ? `<span class="incident-key">${escapeHTML(incident.incidentKey)}</span>` : ''}
          <span class="service-tag">${escapeHTML(incident.serviceName)}</span>
          <span class="env-tag ${envClass}">${incident.environment.toUpperCase()}</span>
          <span class="badge-sev ${incident.severity}">${incident.severity}</span>
          ${incident.occurrenceCount > 1 ? `<span class="duplicate-bubble">x${incident.occurrenceCount} occurrences</span>` : ''}
        </div>
        <div class="meta-right">
          <span class="badge-status ${incident.status}">
            <span class="pulse-dot" style="background-color: var(--status-${incident.status === 'Open' ? 'open' : incident.status === 'Acknowledged' ? 'ack' : 'resolved'}); box-shadow: none; animation: none;"></span>
            ${incident.status}
          </span>
        </div>
      </div>
      
      <div class="incident-message">${escapeHTML(incident.message)}</div>
      
      ${incident.transactionIds && incident.transactionIds.length ? `<div class="transaction-tag">TXID: ${escapeHTML(incident.transactionIds.join(', '))}</div>` : ''}

      ${infoHtml}
      ${exceptionHtml}
      ${notesHtml}
      
      <div class="incident-meta-row">
        <div class="timestamp-info">
          First seen: ${formatDate(incident.firstOccurrence)}
          ${incident.occurrenceCount > 1 ? ` | Last seen: ${formatDate(incident.lastOccurrence)}` : ''}
        </div>
        <div class="incident-actions">
          ${actionButtons}
        </div>
      </div>
    `;
    
    container.appendChild(card);
  });
  
  lucide.createIcons();
  setupPagination(data.total);
}

window.openStatusModal = function(id, recommendedStatus) {
  document.getElementById('modal-incident-id').value = id;
  document.getElementById('modal-status-select').value = recommendedStatus;
  document.getElementById('modal-notes').value = '';
  
  const modalTitle = document.getElementById('modal-title');
  modalTitle.textContent = recommendedStatus === 'Resolved' ? 'Resolve Incident' : recommendedStatus === 'Acknowledged' ? 'Acknowledge Incident' : 'Reopen Incident';
  
  document.getElementById('status-modal').style.display = 'flex';
};

function closeStatusModal() {
  document.getElementById('status-modal').style.display = 'none';
}

window.toggleCollapsible = function(button) {
  button.classList.toggle('active');
  const content = button.nextElementSibling;
  const icon = button.querySelector('i');
  
  if (content.style.display === 'block') {
    content.style.display = 'none';
    icon.style.transform = 'rotate(0deg)';
  } else {
    content.style.display = 'block';
    icon.style.transform = 'rotate(90deg)';
  }
};

function setupPagination(total) {
  const pag = document.getElementById('pagination');
  const { limit, currentPage } = state.pagination;
  
  if (total <= limit) {
    pag.style.display = 'none';
    return;
  }
  
  pag.style.display = 'flex';
  document.getElementById('page-num').textContent = `Page ${currentPage} of ${Math.ceil(total / limit)}`;
  document.getElementById('btn-prev-page').disabled = currentPage === 1;
  document.getElementById('btn-next-page').disabled = currentPage >= Math.ceil(total / limit);
}

function setupEventListeners() {
  document.getElementById('btn-refresh').addEventListener('click', () => {
    loadIncidentsData();
    fetchMetadata();
    fetchSettings();
  });
  
  // Environment Sidebar buttons click listeners
  const envButtons = document.querySelectorAll('.env-tab-btn');
  envButtons.forEach(btn => {
    btn.addEventListener('click', (e) => {
      // Deactivate all buttons
      envButtons.forEach(b => b.classList.remove('active'));
      
      // Activate clicked button
      const clicked = e.currentTarget;
      clicked.classList.add('active');
      
      // Set environment filter
      state.filters.environment = clicked.dataset.env;
      
      // Reset pagination
      state.pagination.currentPage = 1;
      state.pagination.offset = 0;
      
      // Update sidebar config panel
      updateAlertSettingsBox();
      
      // Reload Incidents Log
      loadIncidentsData();
    });
  });
  
  // Save Settings button click
  document.getElementById('btn-save-settings').addEventListener('click', saveAlertSettings);
  
  // Filter Inputs on Change
  const filterInputs = ['filter-service', 'filter-severity', 'filter-status'];
  filterInputs.forEach(id => {
    document.getElementById(id).addEventListener('change', (e) => {
      const filterKey = id.replace('filter-', '');
      state.filters[filterKey] = e.target.value;
      state.pagination.currentPage = 1;
      state.pagination.offset = 0;
      loadIncidentsData();
    });
  });
  
  let searchDebounce;
  document.getElementById('filter-search').addEventListener('input', (e) => {
    clearTimeout(searchDebounce);
    searchDebounce = setTimeout(() => {
      state.filters.searchText = e.target.value;
      state.pagination.currentPage = 1;
      state.pagination.offset = 0;
      loadIncidentsData();
    }, 300);
  });
  
  document.getElementById('btn-clear-filters').addEventListener('click', () => {
    document.getElementById('filter-search').value = '';
    document.getElementById('filter-service').value = '';
    document.getElementById('filter-severity').value = '';
    document.getElementById('filter-status').value = '';
    
    state.filters.serviceName = '';
    state.filters.severity = '';
    state.filters.status = '';
    state.filters.searchText = '';
    
    state.pagination.currentPage = 1;
    state.pagination.offset = 0;
    loadIncidentsData();
  });
  
  document.getElementById('btn-prev-page').addEventListener('click', () => {
    if (state.pagination.currentPage > 1) {
      state.pagination.currentPage--;
      state.pagination.offset = (state.pagination.currentPage - 1) * state.pagination.limit;
      loadIncidentsData();
    }
  });
  
  document.getElementById('btn-next-page').addEventListener('click', () => {
    state.pagination.currentPage++;
    state.pagination.offset = (state.pagination.currentPage - 1) * state.pagination.limit;
    loadIncidentsData();
  });
  
  document.getElementById('btn-close-modal').addEventListener('click', closeStatusModal);
  document.getElementById('btn-cancel-modal').addEventListener('click', closeStatusModal);
  
  document.getElementById('status-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const id = document.getElementById('modal-incident-id').value;
    const status = document.getElementById('modal-status-select').value;
    const notes = document.getElementById('modal-notes').value;
    
    try {
      const res = await fetch(`/api/incidents/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, notes })
      });
      
      if (!res.ok) throw new Error('Failed to update incident');
      
      closeStatusModal();
      loadIncidentsData();
      fetchMetadata();
    } catch (error) {
      alert(`Error updating incident: ${error.message}`);
    }
  });

  document.getElementById('btn-trigger-simulator').addEventListener('click', () => {
    document.getElementById('simulation-drawer').style.display = 'flex';
    fetchSimulationLogs();
  });

  document.getElementById('btn-close-drawer').addEventListener('click', () => {
    document.getElementById('simulation-drawer').style.display = 'none';
  });

  document.getElementById('btn-send-mock').addEventListener('click', triggerMockIncident);
}

async function fetchSimulationLogs() {
  try {
    const res = await fetch('/api/notifications/log');
    const data = await res.json();
    
    const logsContainer = document.getElementById('simulation-logs');
    if (!data.logs || data.logs.length === 0) {
      logsContainer.innerHTML = `<div class="empty-state">No simulation logs available yet. Trigger an incident to view alerts.</div>`;
      return;
    }
    
    logsContainer.innerHTML = '';
    data.logs.forEach(log => {
      const card = document.createElement('div');
      
      // Detect alert suppression state
      const isSuppressed = log.notifiedChannels.simulated === 'suppressed';
      const cardClass = isSuppressed ? 'failed-alert' : 'success-alert';
      
      const channels = [];
      if (log.notifiedChannels.teams) channels.push('<span class="sim-channel-badge">Teams</span>');
      if (log.notifiedChannels.email) channels.push('<span class="sim-channel-badge">Email</span>');
      if (log.notifiedChannels.simulated === true) channels.push('<span class="sim-channel-badge">Log</span>');
      if (isSuppressed) channels.push('<span class="sim-channel-badge" style="background:#fee2e2; color:#b91c1c;">Alert Suppressed</span>');
      
      card.innerHTML = `
        <div class="sim-log-header">
          <span>${formatDate(log.timestamp)}</span>
          <div>${channels.join(' ')}</div>
        </div>
        <div><strong>Service:</strong> ${escapeHTML(log.incident.serviceName)} (${log.incident.severity})</div>
        <div><strong>Env:</strong> ${log.incident.environment.toUpperCase()}</div>
        ${log.customMessagePrefix ? `<div><strong>Prefix:</strong> <span style="color:#0f766e;">${escapeHTML(log.customMessagePrefix)}</span></div>` : ''}
        <div><strong>Message:</strong> ${escapeHTML(log.incident.message)}</div>
      `;
      logsContainer.appendChild(card);
    });
  } catch (error) {
    console.error('Failed to load simulation logs:', error);
  }
}

async function triggerMockIncident() {
  const services = ['PaymentService', 'AuthService', 'InventoryManager', 'NotificationDispatcher', 'BillingEngine', 'OrderPipeline'];
  const envs = ['production', 'testing', 'development'];
  const severities = ['critical', 'error', 'warning', 'info'];
  
  const errors = {
    critical: [
      'DatabaseConnectionException: Could not connect to primary replica db-prod-01.',
      'PaymentGatewayTimeout: Response from Stripe API exceeded 10000ms SLA cutoff',
      'OutofMemoryError: Heap memory usage exceeded 98% in BillingEngine container pool'
    ],
    error: [
      'InventorySyncFailed: Failed to decrement count for item SKU-9082.',
      'UnauthorizedAccessError: API Key validation failed for external partner request.',
      'ElasticSearchClusterUnhealthy: Red cluster status detected.'
    ],
    warning: [
      'SlowResponseWarning: GET /v1/products took 1420ms (SLA: 1000ms)',
      'DiskSpaceNearingLimit: Disk volume /data/logs utilization is at 84%',
      'RateLimitLimitReached: Client IP 192.168.1.45 hit sliding window rate threshold'
    ],
    info: [
      'DailyReportJobComplete: Aggregated metrics generated for date 2026-07-02',
      'ServiceGracefulReload: InventoryManager reloaded configs from configMap successfully',
      'ClusterScalingTriggered: Node pool scaled up +1 node'
    ]
  };

  const selectedService = services[Math.floor(Math.random() * services.length)];
  const selectedEnv = envs[Math.floor(Math.random() * envs.length)];
  const selectedSev = severities[Math.floor(Math.random() * severities.length)];
  const selectedMsg = errors[selectedSev][Math.floor(Math.random() * errors[selectedSev].length)];
  
  const payload = {
    serviceName: selectedService,
    environment: selectedEnv,
    severity: selectedSev,
    message: selectedMsg,
    transactionId: `tx-${Math.floor(100000 + Math.random() * 900000)}`,
    timestamp: new Date().toISOString()
  };
  
  if (selectedSev === 'critical' || selectedSev === 'error') {
    payload.exception = `Error: ${selectedMsg}\n    at processTicksAndRejections (node:internal/process/task_queues:95:5)\n    at async runWork (/app/${selectedService.toLowerCase()}.js:142:9)`;
  }
  
  try {
    const btn = document.getElementById('btn-send-mock');
    btn.disabled = true;
    btn.textContent = 'Dispatching...';
    
    const res = await fetch('/api/incidents', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });
    
    if (!res.ok) throw new Error('API server rejected alert trigger');
    
    setTimeout(async () => {
      await loadIncidentsData();
      await fetchMetadata();
      btn.disabled = false;
      btn.textContent = 'Trigger Random Incident';
    }, 400);
  } catch (error) {
    alert(`Simulation trigger failed: ${error.message}`);
    btn.disabled = false;
    btn.textContent = 'Trigger Random Incident';
  }
}

function showLoadingState() {
  document.getElementById('incidents-list').innerHTML = `
    <div class="loading-state">
      <div class="spinner"></div>
      <p>Fetching incident logs...</p>
    </div>
  `;
}

function showErrorState() {
  document.getElementById('incidents-list').innerHTML = `
    <div class="empty-state">
      <i data-lucide="cloud-off" style="width: 48px; height: 48px; color: var(--color-critical);"></i>
      <h3>Server Connection Error</h3>
      <p>Could not load data from the Pulse server.</p>
    </div>
  `;
  lucide.createIcons();
}

function formatDate(isoString) {
  if (!isoString) return 'N/A';
  return new Date(isoString).toLocaleString();
}

function escapeHTML(str) {
  if (!str) return '';
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
