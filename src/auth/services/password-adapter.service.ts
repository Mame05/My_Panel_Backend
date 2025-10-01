// src/auth/services/password-adapter.service.ts
import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../prisma/prisma.service';
import * as bcrypt from 'bcryptjs';
import * as crypto from 'crypto';

@Injectable()
export class PasswordAdapterService {
  private readonly desiredCost: number;
  private readonly pepper?: string;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {
    this.desiredCost = this.config.get<number>('BCRYPT_ROUNDS') || 12;
    this.pepper = this.config.get<string>('SECURITY_PEPPER') || undefined;
  }

  /**
   * Compare un mot de passe en clair à un hash (supporte $2y$, $2b$).
   * Rajoute un PEPPER si configuré.
   */
  async compare(plain: string, hash: string): Promise<boolean> {
    if (!hash) return false;

    // Cas spécial “MIGRATED_PASSWORD” (utilisateur forcé à reset)
    if (hash === 'MIGRATED_PASSWORD') return false;

    // Bcrypt (y/a/b)
    if (this.isBcrypt(hash)) {
      const normalized = this.normalizeBcryptPrefix(hash);
      const candidate = this.applyPepper(plain);
      return bcrypt.compare(candidate, normalized);
    }

    // Exemple de legacy MD5 simple (au cas où tu en aurais encore) — optionnel:
    if (this.isLikelyMD5(hash)) {
      const md5 = crypto.createHash('md5').update(this.applyPepper(plain)).digest('hex');
      return md5 === hash;
    }

    // Par défaut: format inconnu
    return false;
  }

  /**
   * Hash sécurisé actuel (bcrypt $2b$ + cost configuré + PEPPER optionnel).
   */
  async hash(plain: string): Promise<string> {
    const rounds = this.desiredCost;
    const candidate = this.applyPepper(plain);
    return bcrypt.hash(candidate, rounds);
  }

  /**
   * Indique si un hash nécessite une mise à niveau (prefix/rounds/format).
   */
  needsRehash(hash: string): boolean {
    if (!this.isBcrypt(hash)) return true;

    const normalized = this.normalizeBcryptPrefix(hash);
    const cost = this.extractBcryptCost(normalized);
    const prefixIsB = normalized.startsWith('$2b$');

    if (!prefixIsB) return true;
    if (typeof cost === 'number' && cost < this.desiredCost) return true;

    return false;
  }

  /**
   * Si le mot de passe est valide ET le hash est legacy, on ré-hash et on met à jour en DB.
   */
  async upgradeIfNeeded(userId: number, currentHash: string, plain: string): Promise<void> {
    if (!currentHash) return;
    if (!this.needsRehash(currentHash)) return;

    const ok = await this.compare(plain, currentHash);
    if (!ok) return;

    const newHash = await this.hash(plain);
    await this.prisma.user.update({
      where: { id: userId },
      data: { password_hash: newHash, last_password_change: new Date() },
    });
  }

  // -------- Helpers --------

  private applyPepper(plain: string): string {
    return this.pepper ? `${plain}${this.pepper}` : plain;
  }

  private isBcrypt(hash: string): boolean {
    // $2a$, $2y$, $2b$
    return /^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(hash);
  }

  private normalizeBcryptPrefix(hash: string): string {
    // PHP génère souvent $2y$ — Node bcrypt gère très bien si on remplace par $2b$
    if (hash.startsWith('$2y$')) return '$2b$' + hash.slice(4);
    // $2a$ peut rester, mais on préfère $2b$ → normaliser aussi
    if (hash.startsWith('$2a$')) return '$2b$' + hash.slice(4);
    return hash;
  }

  private extractBcryptCost(hash: string): number | null {
    try {
      const parts = hash.split('$'); // ["", "2b", "12", "..."]
      return parseInt(parts[2], 10);
    } catch {
      return null;
    }
  }

  private isLikelyMD5(hash: string): boolean {
    return /^[a-f0-9]{32}$/i.test(hash);
  }
}
