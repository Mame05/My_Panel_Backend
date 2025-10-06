// src/reference-data/controllers/regions.controller.ts

import { Controller, Get, Param, ParseIntPipe, Query, Optional } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiQuery } from '@nestjs/swagger';
import { RegionsService } from '../services/regions.service';

@ApiTags('Regions')
@Controller('regions')
export class RegionsController {
  constructor(private readonly regionsService: RegionsService) {}

  @Get()
  @ApiOperation({ summary: 'Get all regions' })
  @ApiResponse({ status: 200, description: 'List of regions' })
  @ApiQuery({ name: 'country_id', required: false, type: Number })
  @ApiQuery({ name: 'active', required: false, type: String })
  async findAll(
    @Query('country_id') countryId?: string, // ✅ Changer en string puis convertir
    @Query('active') active?: string
  ) {
    const isActive = active === 'true' ? true : active === 'false' ? false : undefined;
    const parsedCountryId = countryId ? parseInt(countryId, 10) : undefined;

    return this.regionsService.findAll(parsedCountryId, isActive);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get region by ID' })
  @ApiResponse({ status: 200, description: 'Region details' })
  @ApiResponse({ status: 404, description: 'Region not found' })
  async findOne(@Param('id', ParseIntPipe) id: number) {
    return this.regionsService.findOne(id);
  }

  @Get(':id/cities')
  @ApiOperation({ summary: 'Get cities by region' })
  @ApiResponse({ status: 200, description: 'List of cities' })
  async getCities(@Param('id', ParseIntPipe) id: number) {
    return this.regionsService.getCities(id);
  }
}