// src/reference-data/controllers/professions.controller.ts

import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { ProfessionsService } from '../services/professions.service';

@ApiTags('Professions')
@Controller('professions')
export class ProfessionsController {
  constructor(private readonly professionsService: ProfessionsService) {}

  @Get()
  @ApiOperation({ summary: 'Get all professions' })
  @ApiResponse({ status: 200, description: 'List of professions' })
  async findAll(@Query('active') active?: string) {
    const isActive = active === 'true' ? true : active === 'false' ? false : undefined;
    return this.professionsService.findAll(isActive);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get profession by ID' })
  @ApiResponse({ status: 200, description: 'Profession details' })
  @ApiResponse({ status: 404, description: 'Profession not found' })
  async findOne(@Param('id', ParseIntPipe) id: number) {
    return this.professionsService.findOne(id);
  }
}