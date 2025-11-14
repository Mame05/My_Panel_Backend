// src/reference-data/controllers/cities.controller.ts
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
  ApiQuery,
  ApiParam
} from '@nestjs/swagger';
import { CitiesService } from '../services/cities.service';
import { CreateCityDto } from '../dto/create-city.dto';
import { UpdateCityDto } from '../dto/update-city.dto';
import { ReorderCitiesDto } from '../dto/reorder-cities.dto';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { Public } from '../../auth/decorators/public.decorator';

@ApiTags('Cities')
@Controller('cities')
export class CitiesController {
  constructor(private readonly citiesService: CitiesService) {}

  // ========== ENDPOINTS PUBLICS ==========

  @Public()
  @Get()
  @ApiOperation({
    summary: 'Get all cities (Public)',
    description: 'Récupère la liste de toutes les villes avec filtres optionnels'
  })
  @ApiQuery({ name: 'region_id', required: false, type: Number, description: 'Filter by region ID' })
  @ApiQuery({ name: 'active', required: false, type: String, enum: ['true', 'false'] })
  @ApiResponse({ status: 200, description: 'List of cities' })
  async findAll(
    @Query('region_id') regionId?: string,
    @Query('active') active?: string
  ) {
    const isActive = active === 'true' ? true : active === 'false' ? false : undefined;
    const parsedRegionId = regionId ? parseInt(regionId, 10) : undefined;
    return this.citiesService.findAll(parsedRegionId, isActive);
  }

  @Public()
  @Get('stats')
  @ApiOperation({ summary: 'Get cities statistics (Public)' })
  @ApiResponse({ status: 200, description: 'Cities statistics' })
  async getStats() {
    return this.citiesService.getStats();
  }

  @Public()
  @Get('search')
  @ApiOperation({ summary: 'Search cities by name (Public)' })
  @ApiQuery({ name: 'q', required: true, type: String })
  @ApiQuery({ name: 'limit', required: false, type: Number, description: 'Max results (default: 20)' })
  @ApiResponse({ status: 200, description: 'Search results' })
  async search(
    @Query('q') query: string,
    @Query('limit') limit?: string
  ) {
    const parsedLimit = limit ? parseInt(limit, 10) : 20;
    return this.citiesService.search(query, parsedLimit);
  }

  @Public()
  @Get('region/:regionId')
  @ApiOperation({ summary: 'Get active cities by region (Public)' })
  @ApiParam({ name: 'regionId', type: 'number' })
  @ApiResponse({ status: 200, description: 'List of active cities in region' })
  async findActiveByRegion(@Param('regionId', ParseIntPipe) regionId: number) {
    return this.citiesService.findActiveByRegion(regionId);
  }

  @Public()
  @Get('region/:regionId/stats')
  @ApiOperation({ summary: 'Get cities statistics by region (Public)' })
  @ApiParam({ name: 'regionId', type: 'number' })
  @ApiResponse({ status: 200, description: 'Cities statistics for the region' })
  async getStatsByRegion(@Param('regionId', ParseIntPipe) regionId: number) {
    return this.citiesService.getStatsByRegion(regionId);
  }

  @Public()
  @Get('country/:countryId/major')
  @ApiOperation({ summary: 'Get major cities by country (Public)' })
  @ApiParam({ name: 'countryId', type: 'number' })
  @ApiResponse({ status: 200, description: 'List of major cities in country' })
  async findMajorCitiesByCountry(@Param('countryId', ParseIntPipe) countryId: number) {
    return this.citiesService.findMajorCitiesByCountry(countryId);
  }

  @Public()
  @Get('by-code/:code/region/:regionId')
  @ApiOperation({ summary: 'Get city by code and region (Public)' })
  @ApiParam({ name: 'code', type: 'string' })
  @ApiParam({ name: 'regionId', type: 'number' })
  @ApiResponse({ status: 200, description: 'City details' })
  @ApiResponse({ status: 404, description: 'City not found' })
  async findByCode(
    @Param('code') code: string,
    @Param('regionId', ParseIntPipe) regionId: number
  ) {
    return this.citiesService.findByCode(code, regionId);
  }

  @Public()
  @Get(':id')
  @ApiOperation({
    summary: 'Get city by ID (Public)',
    description: 'Récupère les détails d\'une ville spécifique'
  })
  @ApiParam({ name: 'id', type: 'number', description: 'City ID' })
  @ApiResponse({ status: 200, description: 'City details' })
  @ApiResponse({ status: 404, description: 'City not found' })
  async findOne(@Param('id', ParseIntPipe) id: number) {
    return this.citiesService.findOne(id);
  }

  // ========== ENDPOINTS PROTÉGÉS (ADMIN) ==========

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a new city (Admin only)' })
  @ApiResponse({ status: 201, description: 'City created successfully' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 409, description: 'City already exists' })
  async create(@Body() createCityDto: CreateCityDto) {
    return this.citiesService.create(createCityDto);
  }

  @Patch('reorder')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Reorder cities (Admin only)' })
  @ApiResponse({ status: 200, description: 'Cities reordered successfully' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  async reorder(@Body() reorderDto: ReorderCitiesDto) {
    return this.citiesService.reorder(reorderDto);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update a city (Admin only)' })
  @ApiResponse({ status: 200, description: 'City updated successfully' })
  @ApiResponse({ status: 404, description: 'City not found' })
  @ApiResponse({ status: 409, description: 'City code/name already exists' })
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateCityDto: UpdateCityDto
  ) {
    return this.citiesService.update(id, updateCityDto);
  }

  @Patch(':id/toggle-active')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Toggle city active status (Admin only)' })
  @ApiResponse({ status: 200, description: 'City status toggled' })
  @ApiResponse({ status: 404, description: 'City not found' })
  async toggleActive(@Param('id', ParseIntPipe) id: number) {
    return this.citiesService.toggleActive(id);
  }

  @Patch(':id/toggle-major')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Toggle city major status (Admin only)' })
  @ApiResponse({ status: 200, description: 'City major status toggled' })
  @ApiResponse({ status: 404, description: 'City not found' })
  async toggleMajor(@Param('id', ParseIntPipe) id: number) {
    return this.citiesService.toggleMajor(id);
  }

  @Patch(':id/deactivate')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Deactivate a city (Admin only)' })
  @ApiResponse({ status: 200, description: 'City deactivated' })
  @ApiResponse({ status: 404, description: 'City not found' })
  async deactivate(@Param('id', ParseIntPipe) id: number) {
    return this.citiesService.deactivate(id);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a city (Super Admin only)' })
  @ApiResponse({ status: 204, description: 'City deleted successfully' })
  @ApiResponse({ status: 400, description: 'Cannot delete city with associated users' })
  @ApiResponse({ status: 404, description: 'City not found' })
  async remove(@Param('id', ParseIntPipe) id: number) {
    await this.citiesService.remove(id);
  }
}
