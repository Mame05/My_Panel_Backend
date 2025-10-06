// src/reference-data/controllers/education-levels.controller.ts

import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse } from '@nestjs/swagger';
import { EducationLevelsService } from '../services/education-levels.service';

@ApiTags('Education Levels')
@Controller('education-levels')
export class EducationLevelsController {
  constructor(private readonly educationLevelsService: EducationLevelsService) {}

  @Get()
  @ApiOperation({ summary: 'Get all education levels' })
  @ApiResponse({ status: 200, description: 'List of education levels' })
  async findAll(@Query('active') active?: string) {
    const isActive = active === 'true' ? true : active === 'false' ? false : undefined;
    return this.educationLevelsService.findAll(isActive);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get education level by ID' })
  @ApiResponse({ status: 200, description: 'Education level details' })
  @ApiResponse({ status: 404, description: 'Education level not found' })
  async findOne(@Param('id', ParseIntPipe) id: number) {
    return this.educationLevelsService.findOne(id);
  }
}