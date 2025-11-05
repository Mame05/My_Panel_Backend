import { Injectable, BadRequestException } from '@nestjs/common';
import { v2 as cloudinary, UploadApiResponse, UploadApiErrorResponse } from 'cloudinary';
import * as streamifier from 'streamifier';

export interface CloudinaryUploadOptions {
  folder: string;
  resource_type?: 'image' | 'video' | 'raw' | 'auto';
  transformation?: any[];
  public_id?: string;
}

export interface CloudinaryUploadResult {
  url: string;
  publicId: string;
  metadata: {
    width: number;
    height: number;
    format: string;
    size: number;
    createdAt: string;
  };
}

@Injectable()
export class CloudinaryService {
  /**
   * Upload un fichier vers Cloudinary
   */
  async uploadFile(
    file: Express.Multer.File,
    options: CloudinaryUploadOptions,
  ): Promise<CloudinaryUploadResult> {
    try {
      // Validation du type de fichier
      if (!this.isValidImageType(file.mimetype)) {
        throw new BadRequestException(
          'Type de fichier invalide. Seuls JPG, PNG, WEBP et GIF sont acceptés.',
        );
      }

      // Validation de la taille (5MB max)
      const maxSize = 5 * 1024 * 1024;
      if (file.size > maxSize) {
        throw new BadRequestException(
          'Fichier trop volumineux. Taille maximale : 5MB',
        );
      }

      // Upload vers Cloudinary
      const result = await this.uploadStream(file.buffer, options);

      return {
        url: result.secure_url,
        publicId: result.public_id,
        metadata: {
          width: result.width,
          height: result.height,
          format: result.format,
          size: result.bytes,
          createdAt: result.created_at,
        },
      };
    } catch (error) {
      if (error instanceof BadRequestException) {
        throw error;
      }
      throw new BadRequestException(
        `Erreur lors de l'upload : ${error.message}`,
      );
    }
  }

  /**
   * Upload un avatar utilisateur
   */
  async uploadAvatar(
    file: Express.Multer.File,
    userId: number,
  ): Promise<CloudinaryUploadResult> {
    const options: CloudinaryUploadOptions = {
      folder: 'afrik-survey/avatars',
      public_id: `user_${userId}_${Date.now()}`,
      resource_type: 'image',
      transformation: [
        { width: 400, height: 400, crop: 'fill', gravity: 'face' },
        { quality: 'auto', fetch_format: 'auto' },
      ],
    };

    return this.uploadFile(file, options);
  }

  /**
   * Supprimer une image
   */
  async deleteFile(publicId: string): Promise<void> {
    try {
      await cloudinary.uploader.destroy(publicId);
    } catch (error) {
      console.error('Erreur suppression image:', error);
    }
  }

  /**
   * Supprimer un avatar
   */
  async deleteAvatar(publicId: string): Promise<void> {
    if (publicId) {
      await this.deleteFile(publicId);
    }
  }

  /**
   * Obtenir URLs de différentes tailles
   */
  getAvatarUrls(publicId: string) {
    return {
      thumbnail: this.getTransformedUrl(publicId, { width: 50, height: 50, crop: 'fill' }),
      small: this.getTransformedUrl(publicId, { width: 100, height: 100, crop: 'fill' }),
      medium: this.getTransformedUrl(publicId, { width: 200, height: 200, crop: 'fill' }),
      large: this.getTransformedUrl(publicId, { width: 400, height: 400, crop: 'fill' }),
    };
  }

  /**
   * Générer URL transformée
   */
  getTransformedUrl(publicId: string, transformation: any): string {
    return cloudinary.url(publicId, {
      transformation,
      secure: true,
    });
  }

  /**
   * Upload via stream
   */
  private uploadStream(
    buffer: Buffer,
    options: CloudinaryUploadOptions,
  ): Promise<UploadApiResponse> {
    return new Promise((resolve, reject) => {
      const uploadStream = cloudinary.uploader.upload_stream(
        options,
        (error: UploadApiErrorResponse | undefined, result: UploadApiResponse | undefined) => {
          if (error) return reject(error);
          if (result) resolve(result);
        },
      );

      streamifier.createReadStream(buffer).pipe(uploadStream);
    });
  }

  /**
   * Valider type MIME
   */
  private isValidImageType(mimetype: string): boolean {
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];
    return allowedTypes.includes(mimetype);
  }
}