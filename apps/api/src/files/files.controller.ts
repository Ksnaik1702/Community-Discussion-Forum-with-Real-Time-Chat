import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Logger,
  NotFoundException,
  OnModuleInit,
  Param,
  Post,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  CreateBucketCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { IsString } from 'class-validator';
import { randomUUID } from 'crypto';
import { Response } from 'express';
import * as fs from 'fs';
import * as path from 'path';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');
const ALLOWED_MIME = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
  'application/pdf',
  'text/plain',
]);

class PresignDto {
  @IsString()
  filename!: string;

  @IsString()
  contentType!: string;
}

@Controller('files')
export class FilesController implements OnModuleInit {
  private readonly logger = new Logger(FilesController.name);
  private s3: S3Client | null = null;
  private readonly driver = process.env.STORAGE_DRIVER || 'local';
  private readonly bucket = process.env.S3_BUCKET || 'community-uploads';

  constructor() {
    if (!fs.existsSync(UPLOAD_DIR)) {
      fs.mkdirSync(UPLOAD_DIR, { recursive: true });
    }
    if (this.driver === 's3' && process.env.S3_ENDPOINT) {
      this.s3 = new S3Client({
        endpoint: process.env.S3_ENDPOINT,
        region: process.env.S3_REGION || 'us-east-1',
        forcePathStyle: true,
        credentials: {
          accessKeyId: process.env.S3_ACCESS_KEY || 'minioadmin',
          secretAccessKey: process.env.S3_SECRET_KEY || 'minioadmin',
        },
      });
    }
  }

  async onModuleInit() {
    if (!this.s3 || this.driver !== 's3') return;
    try {
      await this.s3.send(new HeadBucketCommand({ Bucket: this.bucket }));
    } catch {
      try {
        await this.s3.send(new CreateBucketCommand({ Bucket: this.bucket }));
        this.logger.log(`Created S3 bucket "${this.bucket}"`);
      } catch (err) {
        this.logger.warn(`Could not ensure S3 bucket "${this.bucket}": ${(err as Error).message}`);
      }
    }
  }

  @Post('upload')
  @UseGuards(JwtAuthGuard)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 5 * 1024 * 1024 }, // 5 MB limit
    }),
  )
  async upload(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('No file uploaded');
    }
    if (!ALLOWED_MIME.has(file.mimetype)) {
      throw new BadRequestException('Unsupported file type');
    }

    const ext = path.extname(file.originalname).replace(/[^a-zA-Z0-9.]/g, '') || '.bin';
    const key = `${randomUUID()}${ext}`;

    if (this.s3 && this.driver === 's3') {
      await this.s3.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: key,
          Body: file.buffer,
          ContentType: file.mimetype,
        }),
      );
      const base = (process.env.S3_PUBLIC_URL || process.env.S3_ENDPOINT || '').replace(/\/$/, '');
      return {
        key,
        url: `${base}/${this.bucket}/${key}`,
        mimeType: file.mimetype,
        size: file.size,
      };
    }

    fs.writeFileSync(path.join(UPLOAD_DIR, key), file.buffer);
    return {
      key,
      url: `/files/${key}`,
      mimeType: file.mimetype,
      size: file.size,
    };
  }

  @Post('presign')
  @UseGuards(JwtAuthGuard)
  async presign(@Body() dto: PresignDto) {
    if (!this.s3) {
      throw new BadRequestException('S3 storage is not enabled; use POST /files/upload');
    }
    if (!ALLOWED_MIME.has(dto.contentType)) {
      throw new BadRequestException('Unsupported contentType');
    }
    const ext = path.extname(dto.filename).replace(/[^a-zA-Z0-9.]/g, '') || '.bin';
    const key = `${randomUUID()}${ext}`;
    const command = new PutObjectCommand({
      Bucket: this.bucket,
      Key: key,
      ContentType: dto.contentType,
    });
    const uploadUrl = await getSignedUrl(this.s3, command, { expiresIn: 300 });
    return { key, uploadUrl };
  }

  @Get(':filename')
  getFile(@Param('filename') filename: string, @Res() res: Response) {
    const safeName = path.basename(filename);
    const fullPath = path.join(UPLOAD_DIR, safeName);
    if (!fs.existsSync(fullPath)) {
      throw new NotFoundException('File not found');
    }
    return res.sendFile(fullPath);
  }
}
