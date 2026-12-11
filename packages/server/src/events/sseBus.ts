import type { ServerResponse } from 'node:http';

export interface SseEvent {
  type:
    | 'connected'
    | 'project:changed'
    | 'version:changed'
    | 'case:changed'
    | 'run:ingested'
    | 'triage:updated'
    | 'fix:recorded'
    | 'environment:changed'
    | 'runner:updated'
    | 'runner:log';
  projectKey?: string;
  versionName?: string;
  payload?: Record<string, unknown>;
  timestamp: string;
}

export class SseBus {
  private clients = new Set<ServerResponse>();
  private heartbeatTimer: NodeJS.Timeout | null = null;

  constructor() {
    this.heartbeatTimer = setInterval(() => {
      for (const res of this.clients) {
        try {
          res.write(`: heartbeat ${Date.now()}\n\n`);
        } catch {
          this.clients.delete(res);
        }
      }
    }, 20000);
    this.heartbeatTimer.unref?.();
  }

  subscribe(res: ServerResponse): () => void {
    this.clients.add(res);
    this.sendToClient(res, {
      type: 'connected',
      timestamp: new Date().toISOString(),
    });
    return () => {
      this.clients.delete(res);
    };
  }

  publish(event: Omit<SseEvent, 'timestamp'>): void {
    const full: SseEvent = {
      ...event,
      timestamp: new Date().toISOString(),
    };
    for (const res of this.clients) {
      this.sendToClient(res, full);
    }
  }

  private sendToClient(res: ServerResponse, event: SseEvent): void {
    try {
      res.write(`event: ${event.type}\n`);
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    } catch {
      this.clients.delete(res);
    }
  }

  close(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    this.clients.clear();
  }
}
