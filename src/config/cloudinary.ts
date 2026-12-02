import { Cloudinary } from '@cloudinary/url-gen';
import { auto } from '@cloudinary/url-gen/actions/resize';
import { autoGravity } from '@cloudinary/url-gen/qualifiers/gravity';

const cloudName = import.meta.env.VITE_CLOUDINARY_CLOUD_NAME as string | undefined;
export const cloudinaryUploadPreset = import.meta.env.VITE_CLOUDINARY_UPLOAD_PRESET as
  | string
  | undefined;

export const isCloudinaryConfigured = Boolean(cloudName);
export const isCloudinaryUploadConfigured = Boolean(cloudName && cloudinaryUploadPreset);

/**
 * Env-driven Cloudinary instance for optimized image delivery.
 * Never place Cloudinary API keys or secrets in frontend code.
 */
export const cld = cloudName
  ? new Cloudinary({
      cloud: {
        cloudName,
      },
    })
  : null;

/**
 * Build an auto-formatted, auto-quality, smart-cropped Cloudinary image.
 */
export function getOptimizedImage(publicId: string, width = 500, height = 500) {
  if (!cld) return null;

  return cld
    .image(publicId)
    .format('auto')
    .quality('auto')
    .resize(auto().gravity(autoGravity()).width(width).height(height));
}

export interface CloudinaryUploadResult {
  secureUrl: string;
  publicId: string;
}

const MAX_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB

/**
 * Upload a profile image directly to Cloudinary using an unsigned upload preset.
 */
export async function uploadProfileImageToCloudinary(
  file: File,
  folder = 'cricpulse/profiles'
): Promise<CloudinaryUploadResult> {
  if (!cloudName || !cloudinaryUploadPreset) {
    throw new Error(
      'Cloudinary unsigned upload is not configured. Set VITE_CLOUDINARY_CLOUD_NAME and VITE_CLOUDINARY_UPLOAD_PRESET in .env.'
    );
  }

  if (!file.type.startsWith('image/')) {
    throw new Error('Please select a valid image file (JPG, PNG, or WebP).');
  }

  if (file.size > MAX_IMAGE_BYTES) {
    throw new Error('Image size must be 5 MB or less.');
  }

  const formData = new FormData();
  formData.append('file', file);
  formData.append('upload_preset', cloudinaryUploadPreset);
  formData.append('folder', folder);

  const response = await fetch(
    `https://api.cloudinary.com/v1_1/${encodeURIComponent(cloudName)}/image/upload`,
    {
      method: 'POST',
      body: formData,
    }
  );

  if (!response.ok) {
    const errorBody = (await response.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    throw new Error(
      errorBody?.error?.message ?? 'Cloudinary upload failed. Please try again.'
    );
  }

  const data = (await response.json()) as {
    secure_url: string;
    public_id: string;
  };

  return {
    secureUrl: data.secure_url,
    publicId: data.public_id,
  };
}
