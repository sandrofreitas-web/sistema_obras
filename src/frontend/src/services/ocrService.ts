import { OCRResult } from '../types';
import { apiFetch } from './apiService';

export const ocrService = {
  /**
   * Processa uma imagem de etiqueta exclusivamente via backend (/api/v2/ocr-tag).
   * Propaga ApiError em caso de indisponibilidade ou erro HTTP.
   */
  async processTagImage(
    imageBase64: string,
    mimeType = 'image/jpeg',
    storeHint?: string
  ): Promise<OCRResult> {
    return apiFetch<OCRResult>('/api/v2/ocr-tag', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        imageBase64,
        mimeType,
        storeHint,
      }),
    });
  },
};
