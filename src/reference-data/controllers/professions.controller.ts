// src/reference-data/controllers/professions.controller.ts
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
import { ProfessionsService } from '../services/professions.service';
import { CreateProfessionDto } from '../dto/create-profession.dto';
import { UpdateProfessionDto } from '../dto/update-profession.dto';
import { ReorderProfessionsDto } from '../dto/reorder-professions.dto';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';

@ApiTags('Professions')
@Controller('professions')
export class ProfessionsController {
  constructor(private readonly professionsService: ProfessionsService) {}

  // ========== ENDPOINTS PUBLICS ==========

  @Get()
  @ApiOperation({ summary: 'Get all professions' })
  @ApiQuery({ name: 'active', required: false, type: String, enum: ['true', 'false'] })
  @ApiQuery({ name: 'category', required: false, type: String })
  @ApiResponse({ status: 200, description: 'List of professions' })
  async findAll(
    @Query('active') active?: string,
    @Query('category') category?: string
  ) {
    const isActive = active === 'true' ? true : active === 'false' ? false : undefined;
    return this.professionsService.findAll(isActive, category);
  }

  @Get('categories')
  @ApiOperation({ summary: 'Get all profession categories' })
  @ApiResponse({ status: 200, description: 'List of profession categories' })
  async getCategories() {
    return this.professionsService.getCategories();
  }

  @Get('grouped')
  @ApiOperation({ summary: 'Get professions grouped by category' })
  @ApiQuery({ name: 'active', required: false, type: String, enum: ['true', 'false'] })
  @ApiResponse({ status: 200, description: 'Professions grouped by category' })
  async findGroupedByCategory(@Query('active') active?: string) {
    const isActive = active === 'true' ? true : active === 'false' ? false : undefined;
    return this.professionsService.findGroupedByCategory(isActive);
  }

  @Get('stats')
  @ApiOperation({ summary: 'Get professions statistics' })
  @ApiResponse({ status: 200, description: 'Professions statistics' })
  async getStats() {
    return this.professionsService.getStats();
  }

  @Get('search')
  @ApiOperation({ summary: 'Search professions by name, key, or category' })
  @ApiQuery({ name: 'q', required: true, type: String })
  @ApiResponse({ status: 200, description: 'Search results' })
  async search(@Query('q') query: string) {
    return this.professionsService.search(query);
  }

  @Get('by-key/:key')
  @ApiOperation({ summary: 'Get profession by key' })
  @ApiResponse({ status: 200, description: 'Profession details' })
  @ApiResponse({ status: 404, description: 'Profession not found' })
  async findByKey(@Param('key') key: string) {
    return this.professionsService.findByKey(key);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get profession by ID' })
  @ApiResponse({ status: 200, description: 'Profession details' })
  @ApiResponse({ status: 404, description: 'Profession not found' })
  async findOne(@Param('id', ParseIntPipe) id: number) {
    return this.professionsService.findOne(id);
  }

  // ========== ENDPOINTS PROTÉGÉS (ADMIN) ==========

  @Post()
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a new profession (Admin only)' })
  @ApiResponse({ status: 201, description: 'Profession created successfully' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 409, description: 'Profession already exists' })
  async create(@Body() createProfessionDto: CreateProfessionDto) {
    return this.professionsService.create(createProfessionDto);
  }

  @Patch('reorder')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Reorder professions (Admin only)' })
  @ApiResponse({ status: 200, description: 'Professions reordered successfully' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  async reorder(@Body() reorderDto: ReorderProfessionsDto) {
    return this.professionsService.reorder(reorderDto);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update a profession (Admin only)' })
  @ApiResponse({ status: 200, description: 'Profession updated successfully' })
  @ApiResponse({ status: 404, description: 'Profession not found' })
  @ApiResponse({ status: 409, description: 'Profession key/name already exists' })
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateProfessionDto: UpdateProfessionDto
  ) {
    return this.professionsService.update(id, updateProfessionDto);
  }

  @Patch(':id/toggle-active')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Toggle profession active status (Admin only)' })
  @ApiResponse({ status: 200, description: 'Profession status toggled' })
  @ApiResponse({ status: 404, description: 'Profession not found' })
  async toggleActive(@Param('id', ParseIntPipe) id: number) {
    return this.professionsService.toggleActive(id);
  }

  @Patch(':id/deactivate')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Deactivate a profession (Admin only)' })
  @ApiResponse({ status: 200, description: 'Profession deactivated' })
  @ApiResponse({ status: 404, description: 'Profession not found' })
  async deactivate(@Param('id', ParseIntPipe) id: number) {
    return this.professionsService.deactivate(id);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete a profession (Super Admin only)' })
  @ApiResponse({ status: 204, description: 'Profession deleted successfully' })
  @ApiResponse({ status: 400, description: 'Cannot delete profession with associated users' })
  @ApiResponse({ status: 404, description: 'Profession not found' })
  async remove(@Param('id', ParseIntPipe) id: number) {
    await this.professionsService.remove(id);
  }
}
