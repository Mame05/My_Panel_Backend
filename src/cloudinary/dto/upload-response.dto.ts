export class ImageMetadataDto {
  width: number;
  height: number;
  format: string;
  size: number;
  createdAt: string;
}

export class UploadResponseDto {
  url: string;
  publicId: string;
  metadata: ImageMetadataDto;
}