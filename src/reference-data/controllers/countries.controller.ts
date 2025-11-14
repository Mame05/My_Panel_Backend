// src/reference-data/controllers/countries.controller.ts
import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Body,
  Param,
  ParseIntPipe,
  Query,
  HttpCode,
  HttpStatus,
  UseGuards
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery
} from '@nestjs/swagger';
import { CountriesService } from '../services/countries.service';
import { CreateCountryDto } from '../dto/create-country.dto';
import { UpdateCountryDto } from '../dto/update-country.dto';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { Public } from '../../auth/decorators/public.decorator';

@ApiTags('Countries')
@Controller('countries')
export class CountriesController {
  constructor(private readonly countriesService: CountriesService) {}

  // ========== ENDPOINTS PUBLICS ==========

  @Public()
  @Get()
  @ApiOperation({ summary: 'Get all countries (Public)' })
  @ApiQuery({ name: 'active', required: false, type: String, enum: ['true', 'false'] })
  @ApiResponse({ status: 200, description: 'List of countries' })
  async findAll(@Query('active') active?: string) {
    const isActive = active === 'true' ? true : active === 'false' ? false : undefined;
    return this.countriesService.findAll(isActive);
  }

  @Public()
  @Get('stats')
  @ApiOperation({ summary: 'Get countries statistics (Public)' })
  @ApiResponse({ status: 200, description: 'Countries statistics' })
  async getStats() {
    return this.countriesService.getStats();
  }

  @Public()
  @Get('search')
  @ApiOperation({ summary: 'Search countries by name, code, or short name (Public)' })
  @ApiQuery({ name: 'q', required: true, type: String })
  @ApiResponse({ status: 200, description: 'Search results' })
  async search(@Query('q') query: string) {
    return this.countriesService.search(query);
  }

  @Public()
  @Get('by-code/:code')
  @ApiOperation({ summary: 'Get country by code (Public)' })
  @ApiResponse({ status: 200, description: 'Country details' })
  @ApiResponse({ status: 404, description: 'Country not found' })
  async findByCode(@Param('code') code: string) {
    return this.countriesService.findByCode(code);
  }

  @Public()
  @Get(':id')
  @ApiOperation({ summary: 'Get country by ID (Public)' })
  @ApiResponse({ status: 200, description: 'Country details' })
  @ApiResponse({ status: 404, description: 'Country not found' })
  async findOne(@Param('id', ParseIntPipe) id: number) {
    return this.countriesService.findOne(id);
  }

  @Public()
  @Get(':id/regions')
  @ApiOperation({ summary: 'Get regions by country (Public)' })
  @ApiQuery({ name: 'active', required: false, type: String, enum: ['true', 'false'] })
  @ApiResponse({ status: 200, description: 'List of regions' })
  async getRegions(
    @Param('id', ParseIntPipe) id: number,
    @Query('active') active?: string
  ) {
    const isActive = active === 'true' ? true : active === 'false' ? false : undefined;
    return this.countriesService.getRegions(id, isActive);
  }

  @Public()
  @Get(':id/cities')
  @ApiOperation({ summary: 'Get cities by country (Public)' })
  @ApiQuery({ name: 'active', required: false, type: String, enum: ['true', 'false'] })
  @ApiResponse({ status: 200, description: 'List of cities' })
  async getCities(
    @Param('id', ParseIntPipe) id: number,
    @Query('active') active?: string
  ) {
    const isActive = active === 'true' ? true : active === 'false' ? false : undefined;
    return this.countriesService.getCities(id, isActive);
  }

  @Public()
  @Get(':id/hierarchy')
  @ApiOperation({ summary: 'Get complete hierarchy (regions and cities) by country (Public)' })
  @ApiResponse({ status: 200, description: 'Country hierarchy with regions and cities' })
  async getHierarchy(@Param('id', ParseIntPipe) id: number) {
    return this.countriesService.getHierarchy(id);
  }

  @Public()
  @Get(':id/payment-methods')
  @ApiOperation({ summary: 'Get payment methods by country (Public)' })
  @ApiQuery({ name: 'active', required: false, type: String, enum: ['true', 'false'] })
  @ApiResponse({ status: 200, description: 'List of payment methods' })
  async getPaymentMethods(
    @Param('id', ParseIntPipe) id: number,
    @Query('active') active?: string
  ) {
    const isActive = active === 'true' ? true : active === 'false' ? false : undefined;
    return this.countriesService.getPaymentMethods(id, isActive);
  }

  // ========== ENDPOINTS PROTÉGÉS (ADMIN) ==========

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a new country (Admin only)' })
  @ApiResponse({ status: 201, description: 'Country created successfully' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 409, description: 'Country already exists' })
  async create(@Body() createCountryDto: CreateCountryDto) {
    return this.countriesService.create(createCountryDto);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update a country (Admin only)' })
  @ApiResponse({ status: 200, description: 'Country updated successfully' })
  @ApiResponse({ status: 404, description: 'Country not found' })
  @ApiResponse({ status: 409, description: 'Country code/name already exists' })
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateCountryDto: UpdateCountryDto
  ) {
    return this.countriesService.update(id, updateCountryDto);
  }

  @Patch(':id/toggle-active')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Toggle country active status (Admin only)' })
  @ApiResponse({ status: 200, description: 'Country status toggled' })
  @ApiResponse({ status: 404, description: 'Country not found' })
  async toggleActive(@Param('id', ParseIntPipe) id: number) {
    return this.countriesService.toggleActive(id);
  }

  @Patch(':id/deactivate')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Deactivate a country (Admin only)' })
  @ApiResponse({ status: 200, description: 'Country deactivated' })
  @ApiResponse({ status: 404, description: 'Country not found' })
  async deactivate(@Param('id', ParseIntPipe) id: number) {
    return this.countriesService.deactivate(id);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a country (Super Admin only)' })
  @ApiResponse({ status: 204, description: 'Country deleted successfully' })
  @ApiResponse({ status: 400, description: 'Cannot delete country with associated data' })
  @ApiResponse({ status: 404, description: 'Country not found' })
  async remove(@Param('id', ParseIntPipe) id: number) {
    await this.countriesService.remove(id);
  }
}
