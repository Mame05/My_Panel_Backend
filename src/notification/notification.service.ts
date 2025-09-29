// src/notification/notification.service.ts
import { Injectable } from '@nestjs/common';

@Injectable()
export class NotificationService {
  async sendSMS(phone: string, message: string) {
    // Implémentation SMS
  }

  async sendEmail(params: any) {
    // Implémentation email
  }

  async createNotification(data: any) {
    // Création notification
  }

  async sendNotification(userId: number, data: any) {
    // Envoi notification
  }
}