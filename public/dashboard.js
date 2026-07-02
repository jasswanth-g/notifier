// Pulse Dashboard Controller

let trendChartInstance = null;
let severityChartInstance = null;
let refreshInterval = null;

const THEME_COLORS = {
  critical: '#ef4444',
  error: '#f97316',
  warning: '#eab308',
  info: '#3b82f6',
  open: '#f43f5e',
  acknowledged: '#a855f7',
  resolved: '#10b981',
};

document.addEventListener('DOMContentLoaded', () => {
  lucide.createIcons();
  
  loadDashboardData();
  
  document.getElementById('btn-refresh').addEventListener('click', () => {
    loadDashboardData();
  });
  
  // Set auto-refresh
  refreshInterval = setInterval(() => {
    loadDashboardData(true);
  }, 10000);
});

async function loadDashboardData(silent = false) {
  try {
    if (!silent) {
      showLoadingState();
    }
    
    const [stats, recentResult] = await Promise.all([
      fetchStats(),
      fetchRecentIncidents()
    ]);
    
    renderStats(stats);
    renderCharts(stats);
    renderRecentIssues(recentResult.items);
    renderDistressedServices(stats.topServices);
  } catch (error) {
    console.error('Error loading dashboard data:', error);
    showErrorState();
  }
}

async function fetchStats() {
  const res = await fetch('/api/incidents/stats');
  return await res.json();
}

async function fetchRecentIncidents() {
  // Query only open or acknowledged incidents, sorting by recency
  const res = await fetch('/api/incidents?limit=3');
  return await res.json();
}

function renderStats(stats) {
  const openCount = stats.status.Open || 0;
  const ackCount = stats.status.Acknowledged || 0;
  const resolvedCount = stats.status.Resolved || 0;
  
  const totalUnique = openCount + ackCount + resolvedCount;
  const activeCount = openCount + ackCount;
  const criticalCount = stats.severity.critical || 0;
  const rate = totalUnique > 0 ? Math.round((resolvedCount / totalUnique) * 100) : 0;
  
  document.getElementById('val-total-incidents').textContent = totalUnique;
  document.getElementById('val-active-incidents').textContent = activeCount;
  document.getElementById('val-critical-incidents').textContent = criticalCount;
  document.getElementById('val-resolution-rate').textContent = `${rate}%`;
}

function renderCharts(stats) {
  const chartFont = { family: "'Plus Jakarta Sans', sans-serif", size: 11 };
  
  // 1. Line Chart: Trend Over Time
  const trendCtx = document.getElementById('chart-trend').getContext('2d');
  const trendData = stats.incidentsOverTime || [];
  
  const labels = trendData.map(d => formatDateShort(d.date));
  const uniqueCounts = trendData.map(d => d.count);
  const totalCounts = trendData.map(d => d.totalOccurrences);
  
  if (trendChartInstance) trendChartInstance.destroy();
  
  trendChartInstance = new Chart(trendCtx, {
    type: 'line',
    data: {
      labels,
      datasets: [
        {
          label: 'Unique Incidents',
          data: uniqueCounts,
          borderColor: THEME_COLORS.info,
          backgroundColor: 'rgba(59, 130, 246, 0.1)',
          fill: true,
          tension: 0.35,
          borderWidth: 2,
        },
        {
          label: 'Total Incidents (Inc. Duplicates)',
          data: totalCounts,
          borderColor: THEME_COLORS.error,
          backgroundColor: 'rgba(249, 115, 22, 0.05)',
          fill: true,
          tension: 0.35,
          borderWidth: 2,
          borderDash: [5, 5]
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { position: 'top', labels: { color: '#475569', font: chartFont } }
      },
      scales: {
        x: { grid: { color: 'rgba(15, 23, 42, 0.05)' }, ticks: { color: '#64748b', font: chartFont } },
        y: { grid: { color: 'rgba(15, 23, 42, 0.05)' }, ticks: { color: '#64748b', font: chartFont, stepSize: 1 }, beginAtZero: true }
      }
    }
  });
  
  // 2. Doughnut Chart: Severity
  const severityCtx = document.getElementById('chart-severity').getContext('2d');
  const critical = stats.severity.critical || 0;
  const error = stats.severity.error || 0;
  const warning = stats.severity.warning || 0;
  const info = stats.severity.info || 0;
  
  if (severityChartInstance) severityChartInstance.destroy();
  
  if (critical === 0 && error === 0 && warning === 0 && info === 0) {
    severityChartInstance = new Chart(severityCtx, {
      type: 'doughnut',
      data: {
        labels: ['No Incidents'],
        datasets: [{ data: [1], backgroundColor: ['rgba(0, 0, 0, 0.04)'], borderWidth: 0 }]
      },
      options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } } }
    });
  } else {
    severityChartInstance = new Chart(severityCtx, {
      type: 'doughnut',
      data: {
        labels: ['Critical', 'Error', 'Warning', 'Info'],
        datasets: [{
          data: [critical, error, warning, info],
          backgroundColor: [THEME_COLORS.critical, THEME_COLORS.error, THEME_COLORS.warning, THEME_COLORS.info],
          borderColor: '#ffffff',
          borderWidth: 2,
        }]
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: { position: 'right', labels: { color: '#475569', font: chartFont } }
        },
        cutout: '70%'
      }
    });
  }
}

function renderRecentIssues(items) {
  const container = document.getElementById('recent-issues-list');
  
  if (!items || items.length === 0) {
    container.innerHTML = `
      <div class="empty-state" style="padding: 30px;">
        <i data-lucide="shield-check" style="width: 32px; height: 32px; color: var(--status-resolved);"></i>
        <h4>System Healthy</h4>
        <p style="font-size: 12px;">No active incident alerts registered recently.</p>
      </div>
    `;
    lucide.createIcons();
    return;
  }
  
  container.innerHTML = '';
  items.slice(0, 3).forEach(incident => {
    const card = document.createElement('div');
    card.className = `recent-issue-card ${incident.severity}`;
    
    const envClass = incident.environment.toLowerCase();
    
    card.innerHTML = `
      <div class="recent-issue-meta">
        <div class="recent-issue-title">
          <span class="service-tag" style="font-size: 12px; padding: 2px 8px;">${escapeHTML(incident.serviceName)}</span>
          <span class="env-tag ${envClass}">${incident.environment.toUpperCase()}</span>
          <span class="badge-sev ${incident.severity}">${incident.severity}</span>
        </div>
        <span class="badge-status ${incident.status}" style="font-size: 10px;">${incident.status}</span>
      </div>
      <div class="recent-issue-message">${escapeHTML(incident.errorMessage)}</div>
      <div class="recent-issue-time">${formatDate(incident.lastOccurrence)}</div>
    `;
    container.appendChild(card);
  });
  
  lucide.createIcons();
}

function renderDistressedServices(services) {
  const container = document.getElementById('distressed-services-list');
  
  if (!services || services.length === 0) {
    container.innerHTML = `<p style="color: var(--text-secondary); text-align: center; font-size: 13px; padding: 20px 0;">No active services reported.</p>`;
    return;
  }
  
  container.innerHTML = '';
  services.forEach(item => {
    const row = document.createElement('div');
    row.style.cssText = 'display: flex; justify-content: space-between; align-items: center; background: rgba(255,255,255,0.03); padding: 12px 16px; border-radius: 8px; border: 1px solid var(--border-color);';
    
    row.innerHTML = `
      <div style="font-weight: 600; color: var(--text-primary);">${escapeHTML(item.service)}</div>
      <div style="display: flex; align-items: center; gap: 8px;">
        <span class="duplicate-bubble" style="background: rgba(239, 68, 68, 0.1); color: var(--color-critical); border-color: rgba(239, 68, 68, 0.2);">
          ${item.incidentCount} cases
        </span>
        <span class="duplicate-bubble">
          ${item.totalOccurrences} runs
        </span>
      </div>
    `;
    container.appendChild(row);
  });
}

function showLoadingState() {
  document.getElementById('recent-issues-list').innerHTML = `
    <div class="loading-state" style="padding: 40px;">
      <div class="spinner"></div>
    </div>
  `;
}

function showErrorState() {
  document.getElementById('recent-issues-list').innerHTML = `
    <div class="empty-state" style="padding: 40px;">
      <i data-lucide="cloud-off" style="width: 32px; height: 32px; color: var(--color-critical);"></i>
      <h4>Unable to Connect</h4>
      <p style="font-size: 12px;">Could not connect to Pulse server.</p>
    </div>
  `;
  lucide.createIcons();
}

function formatDate(isoString) {
  if (!isoString) return '';
  return new Date(isoString).toLocaleString();
}

function formatDateShort(dateString) {
  if (!dateString) return '';
  const parts = dateString.split('-');
  return parts.length === 3 ? `${parts[1]}/${parts[2]}` : dateString;
}

function escapeHTML(str) {
  if (!str) return '';
  return str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
