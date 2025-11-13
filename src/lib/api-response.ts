import { NextResponse } from 'next/server';
import { ApiResponse } from '@/types';
import { logger } from './logger';
import { ZodError } from 'zod';

export function successResponse<T>(data: T, message?: string): NextResponse<ApiResponse<T>> {
  return NextResponse.json({
    success: true,
    data,
    message,
  });
}

export function errorResponse(error: unknown, statusCode: number = 500): NextResponse<ApiResponse> {
  let message = 'An unexpected error occurred';

  if (error instanceof Error) {
    message = error.message;
    logger.error('API Error:', error);
  } else if (error instanceof ZodError) {
    message = error.errors.map((e) => `${e.path.join('.')}: ${e.message}`).join(', ');
    statusCode = 400;
  } else if (typeof error === 'string') {
    message = error;
  }

  logger.error('API Error:', { message, error });

  return NextResponse.json(
    {
      success: false,
      error: message,
    },
    { status: statusCode }
  );
}

export function validationError(message: string): NextResponse<ApiResponse> {
  return NextResponse.json(
    {
      success: false,
      error: message,
    },
    { status: 400 }
  );
}

export function notFoundError(resource: string): NextResponse<ApiResponse> {
  return NextResponse.json(
    {
      success: false,
      error: `${resource} not found`,
    },
    { status: 404 }
  );
}

export function unauthorizedError(message: string = 'Unauthorized'): NextResponse<ApiResponse> {
  return NextResponse.json(
    {
      success: false,
      error: message,
    },
    { status: 401 }
  );
}

export function forbiddenError(message: string = 'Forbidden'): NextResponse<ApiResponse> {
  return NextResponse.json(
    {
      success: false,
      error: message,
    },
    { status: 403 }
  );
}
