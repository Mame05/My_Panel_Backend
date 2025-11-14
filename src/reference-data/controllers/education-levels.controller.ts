// src/reference-data/controllers/education-levels.controller.ts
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
import { EducationLevelsService } from '../services/education-levels.service';
import { CreateEducationLevelDto } from '../dto/create-education-level.dto';
import { UpdateEducationLevelDto } from '../dto/update-education-level.dto';
import { ReorderEducationLevelsDto } from '../dto/reorder-education-levels.dto';
import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';


@ApiTags('Education Levels')
@Controller('education-levels')
export class EducationLevelsController {
  constructor(private readonly educationLevelsService: EducationLevelsService) {}

  // ========== ENDPOINTS PUBLICS ==========

  @Get()
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Get all education levels' })
  @ApiQuery({ name: 'active', required: false, type: String, enum: ['true', 'false'] })
  @ApiResponse({ status: 200, description: 'List of education levels ordered by level' })
  async findAll(@Query('active') active?: string) {
    const isActive = active === 'true' ? true : active === 'false' ? false : undefined;
    return this.educationLevelsService.findAll(isActive);
  }

  @Get('stats')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Get education levels statistics' })
  @ApiResponse({ status: 200, description: 'Education levels statistics and distribution' })
  async getStats() {
    return this.educationLevelsService.getStats();
  }

  @Get('search')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Search education levels by name or key' })
  @ApiQuery({ name: 'q', required: true, type: String })
  @ApiResponse({ status: 200, description: 'Search results' })
  async search(@Query('q') query: string) {
    return this.educationLevelsService.search(query);
  }

  @Get('by-key/:key')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Get education level by key' })
  @ApiResponse({ status: 200, description: 'Education level details' })
  @ApiResponse({ status: 404, description: 'Education level not found' })
  async findByKey(@Param('key') key: string) {
    return this.educationLevelsService.findByKey(key);
  }

  @Get('by-level/:level')
  @UseGuards(JwtAuthGuard)
  @ApiOperation({ summary: 'Get education level by level number' })
  @ApiResponse({ status: 200, description: 'Education level details' })
  @ApiResponse({ status: 404, description: 'Education level not found' })
  async findByLevel(@Param('level', ParseIntPipe) level: number) {
    return this.educationLevelsService.findByLevel(level);
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get education level by ID' })
  @ApiResponse({ status: 200, description: 'Education level details' })
  @ApiResponse({ status: 404, description: 'Education level not found' })
  async findOne(@Param('id', ParseIntPipe) id: number) {
    return this.educationLevelsService.findOne(id);
  }

  // ========== ENDPOINTS PROTÉGÉS (ADMIN) ==========

  @Post()
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a new education level (Admin only)' })
  @ApiResponse({ status: 201, description: 'Education level created successfully' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  @ApiResponse({ status: 409, description: 'Education level already exists' })
  async create(@Body() createEducationLevelDto: CreateEducationLevelDto) {
    return this.educationLevelsService.create(createEducationLevelDto);
  }

  @Patch('reorder')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Reorder education levels (Admin only)' })
  @ApiResponse({ status: 200, description: 'Education levels reordered successfully' })
  @ApiResponse({ status: 400, description: 'Bad request' })
  async reorder(@Body() reorderDto: ReorderEducationLevelsDto) {
    return this.educationLevelsService.reorder(reorderDto);
  }

  @Patch(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update an education level (Admin only)' })
  @ApiResponse({ status: 200, description: 'Education level updated successfully' })
  @ApiResponse({ status: 404, description: 'Education level not found' })
  @ApiResponse({ status: 409, description: 'Education level key/name/level already exists' })
  async update(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateEducationLevelDto: UpdateEducationLevelDto
  ) {
    return this.educationLevelsService.update(id, updateEducationLevelDto);
  }

  @Patch(':id/toggle-active')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Toggle education level active status (Admin only)' })
  @ApiResponse({ status: 200, description: 'Education level status toggled' })
  @ApiResponse({ status: 404, description: 'Education level not found' })
  async toggleActive(@Param('id', ParseIntPipe) id: number) {
    return this.educationLevelsService.toggleActive(id);
  }

  @Patch(':id/deactivate')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Deactivate an education level (Admin only)' })
  @ApiResponse({ status: 200, description: 'Education level deactivated' })
  @ApiResponse({ status: 404, description: 'Education level not found' })
  async deactivate(@Param('id', ParseIntPipe) id: number) {
    return this.educationLevelsService.deactivate(id);
  }

  @Delete(':id')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Delete an education level (Super Admin only)' })
  @ApiResponse({ status: 204, description: 'Education level deleted successfully' })
  @ApiResponse({ status: 400, description: 'Cannot delete education level with associated users' })
  @ApiResponse({ status: 404, description: 'Education level not found' })
  async remove(@Param('id', ParseIntPipe) id: number) {
    await this.educationLevelsService.remove(id);
  }
}
