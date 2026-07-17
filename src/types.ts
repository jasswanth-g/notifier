// Shared domain types.

export type Severity = 'info' | 'warning' | 'error' | 'critical';
export type Status = 'Open' | 'Acknowledged' | 'Resolved';
export type EnvironmentKey = 'production' | 'testing' | 'staging' | 'development';

export interface Incident {
  schemaVersion: number;
  id: number;
  incidentKey: string;
  fingerprint: string;
  serviceName: string;
  environment: string;
  environmentKey: EnvironmentKey;
  severity: Severity;
  message: string;
  exception: string | null;
  transactionIds: string[];
  info: unknown | null;
  status: Status;
  occurrenceCount: number;
  firstOccurrence: string;
  lastOccurrence: string;
  createdAt: string;
  updatedAt: string;
  /** When the incident was moved to Resolved; drives retention cleanup. Null otherwise. */
  resolvedAt?: string | null;
  notes: string | null;
}

/** Normalized input accepted by the incident service. */
export interface ReportInput {
  serviceName: string;
  environment: string;
  severity: Severity;
  message: string;
  exception?: string | null;
  transactionId?: string | null;
  timestamp?: string;
  info?: unknown;
}

/** Fields that may change on a deduplicated recurrence. */
export interface OccurrenceInput {
  exception?: string | null;
  transactionId?: string | null;
  timestamp?: string;
  info?: unknown;
}

export interface QueryFilters {
  serviceName?: string;
  environmentKey?: string;
  severity?: string;
  status?: string;
  searchText?: string;
}

export interface EnvSettings {
  notificationsEnabled: boolean;
  /** Per-env Teams incoming-webhook URL. Empty → falls back to the global config webhook. */
  teamsWebhookUrl: string;
  customMessage: string;
}

export type Settings = Record<EnvironmentKey, EnvSettings>;

export interface NotificationChannels {
  teams: boolean;
  email: boolean;
  simulated: boolean | 'suppressed';
}

export interface NotificationLogEntry {
  timestamp: string;
  notifiedChannels: NotificationChannels;
  customMessagePrefix: string | null;
  incident: {
    id: number;
    incidentKey: string;
    serviceName: string;
    environment: string;
    severity: Severity;
    message: string;
    transactionIds: string[];
    firstOccurrence: string;
  };
}
