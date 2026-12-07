import { InferAttributes } from 'sequelize';
import type { BaseSessionPayload, StorePayload } from '../../modules/auth/utils/auth.type';
import { PosSessionEntry } from '../../modules/point-of-sale/entities/pos-session-entry.entity';
import { PosSessionWithSummary } from '../../modules/point-of-sale/services/pos-session-entry.service';

declare module '@fastify/session' {
  interface SessionData {
    payload: BaseSessionPayload;
  }
}

declare module 'fastify' {
  interface Session {
    payload: BaseSessionPayload;
  }
  interface FastifyRequest {
    user: BaseSessionPayload;
    storeSession: StorePayload;
    posSession?: PosSessionWithSummary,
  }
}
