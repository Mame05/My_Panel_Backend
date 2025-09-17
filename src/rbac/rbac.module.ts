import { Module } from '@nestjs/common';
import { RbacController } from './rbac.controller';
import { PrismaService } from '../../prisma/prisma.service';


@Module({
  controllers: [RbacController],
  providers: [PrismaService],
  exports: [],
})
export class RbacModule {}