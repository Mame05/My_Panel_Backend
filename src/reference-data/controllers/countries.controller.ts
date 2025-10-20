// src/reference-data/controllers/countries.controller.ts

import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiQuery } from '@nestjs/swagger';
import { CountriesService } from '../services/countries.service';
import { Public } from '../../auth/decorators/public.decorator'; // ✅ IMPORT

@ApiTags('Countries')
@Controller('countries')
export class CountriesController {
  constructor(private readonly countriesService: CountriesService) {}

  @Public() // ✅ AJOUTÉ - Rend l'endpoint accessible sans authentification
  @Get()
  @ApiOperation({ summary: 'Get all countries (Public)' })
  @ApiResponse({ status: 200, description: 'List of countries' })
  @ApiQuery({ name: 'active', required: false, type: String })
  async findAll(@Query('active') active?: string) {
    const isActive = active === 'true' ? true : active === 'false' ? false : undefined;
    return this.countriesService.findAll(isActive);
  }


  @Get(':id')
  @ApiOperation({ summary: 'Get country by ID' })
  @ApiResponse({ status: 200, description: 'Country details' })
  @ApiResponse({ status: 404, description: 'Country not found' })
  async findOne(@Param('id', ParseIntPipe) id: number) {
    return this.countriesService.findOne(id);
  }

  @Get(':id/regions')
  @ApiOperation({ summary: 'Get regions by country' })
  @ApiResponse({ status: 200, description: 'List of regions' })
  async getRegions(@Param('id', ParseIntPipe) id: number) {
    return this.countriesService.getRegions(id);
  }

  @Get(':id/cities')
  @ApiOperation({ summary: 'Get cities by country' })
  @ApiResponse({ status: 200, description: 'List of cities' })
  async getCities(@Param('id', ParseIntPipe) id: number) {
    return this.countriesService.getCities(id);
  }
}