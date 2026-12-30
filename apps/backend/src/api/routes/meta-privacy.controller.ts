import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash, createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { PrismaService } from '@gitroom/nestjs-libraries/database/prisma/prisma.service';

function verify(provider: string, signed: unknown) {
  const secret =
    provider === 'threads'
      ? process.env.THREADS_APP_SECRET
      : provider === 'instagram-standalone'
      ? process.env.INSTAGRAM_APP_SECRET
      : undefined;
  if (
    !secret ||
    typeof signed !== 'string' ||
    signed.length > 8192 ||
    !/^[A-Za-z0-9_-]{43}\.[A-Za-z0-9_-]+$/.test(signed)
  ) {
    throw new BadRequestException();
  }
  const [signature, encoded] = signed.split('.');
  const expected = createHmac('sha256', secret).update(encoded).digest();
  if (!timingSafeEqual(expected, Buffer.from(signature, 'base64url'))) {
    throw new BadRequestException();
  }
  let data: { user_id?: unknown; algorithm?: unknown; issued_at?: unknown };
  try {
    data = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8'));
  } catch {
    throw new BadRequestException();
  }
  if (
    data?.algorithm !== 'HMAC-SHA256' ||
    typeof data.user_id !== 'string' ||
    !/^\d{1,32}$/.test(data.user_id) ||
    typeof data.issued_at !== 'number' ||
    !Number.isSafeInteger(data.issued_at) ||
    data.issued_at <= 0 ||
    data.issued_at > Date.now() / 1000 + 300
  ) {
    throw new BadRequestException();
  }
  return { subject: data.user_id, issued: data.issued_at };
}

@Controller('/public/meta-privacy')
export class MetaPrivacyController {
  constructor(private readonly prisma: PrismaService) {}

  @Post(':provider/:action')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async receive(
    @Param('provider') provider: string,
    @Param('action') action: string,
    @Body('signed_request') signed: unknown
  ) {
    if (action !== 'delete' && action !== 'deauthorize')
      throw new NotFoundException();
    const { subject, issued } = verify(provider, signed);
    const base = process.env.NEXT_PUBLIC_BACKEND_URL?.replace(/\/+$/, '');
    if (!base?.startsWith('https://')) throw new ServiceUnavailableException();

    // A retry must never disconnect a profile that has since granted access again.
    const event = createHash('sha256')
      .update(JSON.stringify([provider, action, subject, issued]))
      .digest('hex');
    const code = await this.prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${JSON.stringify(
        [provider, subject]
      )}, 0))`;
      const previous = await tx.metaPrivacyRequest.findUnique({
        where: { event },
      });
      if (previous) return previous.code;
      const code = randomBytes(24).toString('hex');
      const before = new Date((issued + 1) * 1000);
      const { count } = await tx.integration.updateMany({
        where: {
          providerIdentifier: provider,
          internalId: subject,
          OR: [
            { metaAuthorizedAt: { lt: before } },
            { metaAuthorizedAt: null, createdAt: { lt: before } },
          ],
        },
        data: {
          token: '',
          refreshToken: null,
          tokenExpiration: null,
          disabled: true,
          refreshNeeded: true,
        },
      });
      await tx.metaPrivacyRequest.create({
        data: {
          event,
          code,
          provider,
          action,
          subject,
          matched: count,
          issuedAt: new Date(issued * 1000),
        },
      });
      return code;
    });
    if (action === 'deauthorize') return { received: true };
    return {
      confirmation_code: code,
      url: base + '/public/meta-privacy/status/' + code,
    };
  }

  @Get('status/:code')
  @Header('Content-Type', 'text/plain; charset=utf-8')
  @Header('Cache-Control', 'no-store')
  @Header('X-Robots-Tag', 'noindex')
  async status(@Param('code') code: string) {
    if (!/^[a-f0-9]{48}$/.test(code)) throw new NotFoundException();
    const entry = await this.prisma.metaPrivacyRequest.findUnique({
      where: { code },
      select: { completedAt: true, action: true },
    });
    if (entry?.action !== 'delete') throw new NotFoundException();
    return entry.completedAt
      ? 'Juls Ai — данные удалены. Data deletion completed.'
      : 'Juls Ai — запрос на удаление данных в обработке. Deletion request pending. info@generationl.ru';
  }
}
