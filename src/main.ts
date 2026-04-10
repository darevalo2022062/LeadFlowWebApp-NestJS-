import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { json } from 'express';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // IMPORTANTE: Para verificar la firma de Meta (HMAC SHA256) necesitamos
  // el raw body. Se captura antes del parsing de JSON.
  app.use('/webhook/whatsapp', (req: any, res: any, next: any) => {
    json({
      verify: (req: any, _res: any, buf: Buffer) => {
        req.rawBody = buf;
      },
    })(req, res, next);
  });

  app.enableCors({
    origin: process.env.FRONTEND_URL || 'http://localhost:3000',
  });

  const port = process.env.PORT || 3001;
  await app.listen(port);
  console.log(`LeadFlow API running on port ${port}`);
}
bootstrap();
