// src/reference-data/controllers/regions.controller.ts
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
import { RegionsService } from '../services/regions.service';
import { CreateRegionDto } from '../dto/create-region.dto';
import { UpdateRegionDto } from '../dto/update-region.dto';
import { ReorderRegionsDto } from '../dto/reorder-regions.dto';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { Public } from '../../auth/decorators/public.decorator';

@ApiTags('Regions')
@Controller('regions')
export class RegionsController {
  constructor(private readonly regionsService: RegionsService) {}

  // ========== ENDPOINTS PUBLICS ==========

  @Public()
  @Get()
  @ApiOperation({ summary: 'Get all regions (Public)' })
  @ApiQuery({ name: 'country_id', required: false, type: Number })
  @ApiQuery({ name: 'active', required: false, type: String, enum: ['true', 'false'] })
  @ApiResponse({ status: 200, description: 'List of regions' })
  async findAll(
    @Query('country_id') countryId?: string,
    @Query('active') active?: string
  ) {
    const isActive = active === 'true' ? true : active === 'false' ? false : undefined;
    const parsedCountryId = countryId ? parseInt(countryId, 10) : undefined;
    return this.regionsService.findAll(parsedCountryId, isActive);
  }

  @Public()
  @Get('stats')
  @ApiOperation({ summary: 'Get regions statistics (Public)' })
  @ApiResponse({ status: 200, description: 'Regions statistics' })
  async getStats() {
    return this.regionsService.getStats();
  }

  @Public()
  @Get('search')
  @ApiOperation({ summary: 'Search regions by name (Public)' })
  @ApiQuery({ name: 'q', required: true, type: String })
  @ApiQuery({ name: 'limit', required: false, type: Number, description: 'Max results (default: 20)' })
  @ApiResponse({ status: 200, description: 'Search results' })
  async search(
    @Query('q') query: string,
    @Query('limit') limit?: string
  ) {
    const parsedLimit = limit ? parseInt(limit, 10) : 20;
    return this.regionsService.search(query, parsedLimit);
  }

  @Public()
  @Get('country/:countryId/stats')
  @ApiOperation({ summary: 'Get regions statistics by country (Public)' })
  @ApiParam({ name: 'countryId', type: 'number' })
  @ApiResponse({ status: 200, description: 'Regions statistics for the country' })
  async getStatsByCountry(@Param('countryId', ParseIntPipe) countryId: number) {
    return this.regionsService.getStatsByCountry(countryId);
  }

  @Public()
  @Get('country/:countryId/capitals')
  @ApiOperation({ summary: 'Get capital regions by country (Public)' })
  @ApiParam({ name: 'countryId', type: 'number' })
  @ApiResponse({ status: 200, description: 'List of capital regions in country' })
  async findCapitalsByCountry(@Param('countryId', ParseIntPipe) countryId: number) {
    return this.regionsService.findCapitalsByCountry(countryId);
  }

  @Public()
  @Get('by-code/:code/country/:countryId')
  @ApiOperation({ summary: 'Get region by code and country (Public)' })
  @ApiParam({ name: 'code', type: 'string' })
  @ApiParam({ name: 'countryId', type: 'number' })
  @ApiResponse({ status: 200, description: 'Region details' })
  @ApiResponse({ status: 404, description: 'Region not found' })
  async findByCode(
    @Param('code') code: string,
    @Param('countryId', ParseIntPipe) countryId: number
  ) {
    return this.regionsService.findByCode(code, countryId);
  }

  @Public()
  @Get(':id')
  @ApiOperation({ summary: 'Get region by ID (Public)' })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiResponse({ status: 200, description: 'Region details' })
  @ApiResponse({ status: 404, description: 'Region not found' })
  async findOne(@Param('id', ParseIntPipe) id: number) {
    return this.regionsService.findOne(id);
  }

  @Public()
  @Get(':id/cities')
  @ApiOperation({ summary: 'Get cities by region (Public)' })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiQuery({ name: 'active', required: false, type: String, enum: ['true', 'false'] })
  @ApiResponse({ status: 200, description: 'List of cities' })
  async getCities(
    @Param('id', ParseIntPipe) id: number,
    @Query('active') active?: string
  ) {
    const isActive = active === 'true' ? true : active === 'false' ? false : undefined;
    return this.regionsService.getCities(id, isActive);
  }

  @Public()
  @Get(':id/hierarchy')
  @ApiOperation({ summary: 'Get complete hierarchy (region and cities) (Public)' })
  @ApiParam({ name: 'id', type: 'number' })
  @ApiResponse({ status: 200, description: 'Region hierarchy with cities' })
  async getHierarchy(@Param('id', ParseIntPipe) id: number) {
    return this.regionsService.getHierarchy(id);
  }

  // ========== ENDPOINTS PROTÉGÉS (ADMIN) ==========

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a new region (Admin only)' })
  @ApiResponse({ status: 201, description: 'Region created successfully' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 409, description: 'Region already exists' })
  async create(@Body() createRegionDto: CreateRegionDto) {
    return this.regionsService.create(createRegionDto);
  }

  @Patch('reorder')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Reorder regions (Admin only)' })
  @ApiResponse({ status: 200, description: 'Regions reordered successfully' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  async reorder(@Body() reorderDto: ReorderRegionsDto) {
    return this.regionsService.reorder(reorderDto);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update a region (Admin only)' })
  @ApiResponse({ status: 200, description: 'Region updated successfully' })
  @ApiResponse({ status: 404, description: 'Region not found' })
  @ApiResponse({ status: 409, description: 'Region code/name already exists' })
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateRegionDto: UpdateRegionDto
  ) {
    return this.regionsService.update(id, updateRegionDto);
  }

  @Patch(':id/toggle-active')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Toggle region active status (Admin only)' })
  @ApiResponse({ status: 200, description: 'Region status toggled' })
  @ApiResponse({ status: 404, description: 'Region not found' })
  async toggleActive(@Param('id', ParseIntPipe) id: number) {
    return this.regionsService.toggleActive(id);
  }

  @Patch(':id/toggle-capital')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Toggle region capital status (Admin only)' })
  @ApiResponse({ status: 200, description: 'Region capital status toggled' })
  @ApiResponse({ status: 404, description: 'Region not found' })
  async toggleCapital(@Param('id', ParseIntPipe) id: number) {
    return this.regionsService.toggleCapital(id);
  }

  @Patch(':id/deactivate')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Deactivate a region (Admin only)' })
  @ApiResponse({ status: 200, description: 'Region deactivated' })
  @ApiResponse({ status: 404, description: 'Region not found' })
  async deactivate(@Param('id', ParseIntPipe) id: number) {
    return this.regionsService.deactivate(id);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a region (Super Admin only)' })
  @ApiResponse({ status: 204, description: 'Region deleted successfully' })
  @ApiResponse({ status: 400, description: 'Cannot delete region with associated data' })
  @ApiResponse({ status: 404, description: 'Region not found' })
  async remove(@Param('id', ParseIntPipe) id: number) {
    await this.regionsService.remove(id);
  }
}
