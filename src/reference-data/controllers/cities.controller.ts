// ================================================================
// src/reference-data/controllers/cities.controller.ts
// ================================================================

import { Controller, Get, Param, ParseIntPipe, Query } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiQuery, ApiParam } from '@nestjs/swagger';
import { CitiesService } from '../services/cities.service';

@ApiTags('Cities')
@Controller('cities')
export class CitiesController {
  constructor(private readonly citiesService: CitiesService) {}

  /**
   * Récupérer toutes les villes
   * GET /cities
   * Query params: region_id, active
   */
  @Get()
  @ApiOperation({
    summary: 'Get all cities',
    description: 'Récupère la liste de toutes les villes avec filtres optionnels'
  })
  @ApiResponse({
    status: 200,
    description: 'Liste des villes',
    schema: {
      example: [
        {
          id: 1,
          code: 'DKR',
          name: 'Dakar',
          region_id: 1,
          population: 1146053,
          is_major: true,
          latitude: 14.6937,
          longitude: -17.4441,
          postal_code: '10000',
          is_active: true,
          sort_order: 0,
          region: {
            id: 1,
            name: 'Dakar',
            code: 'DKR',
            country: {
              id: 1,
              name: 'Sénégal',
              code: 'SN'
            }
          },
          _count: {
            users: 1234
          }
        }
      ]
    }
  })
  @ApiQuery({
    name: 'region_id',
    required: false,
    type: Number,
    description: 'Filtrer par région (ID)'
  })
  @ApiQuery({
    name: 'active',
    required: false,
    type: String,
    description: 'Filtrer par statut actif (true/false)',
    enum: ['true', 'false']
  })
  async findAll(
    @Query('region_id') regionId?: string,
    @Query('active') active?: string
  ) {
    const isActive = active === 'true' ? true : active === 'false' ? false : undefined;
    const parsedRegionId = regionId ? parseInt(regionId, 10) : undefined;

    return this.citiesService.findAll(parsedRegionId, isActive);
  }

  /**
   * Récupérer une ville par son ID
   * GET /cities/:id
   */
  @Get(':id')
  @ApiOperation({
    summary: 'Get city by ID',
    description: 'Récupère les détails d\'une ville spécifique'
  })
  @ApiParam({ name: 'id', type: 'number', description: 'ID de la ville' })
  @ApiResponse({
    status: 200,
    description: 'Détails de la ville',
    schema: {
      example: {
        id: 1,
        code: 'DKR',
        name: 'Dakar',
        region_id: 1,
        population: 1146053,
        is_major: true,
        latitude: 14.6937,
        longitude: -17.4441,
        postal_code: '10000',
        is_active: true,
        sort_order: 0,
        created_at: '2024-01-15T10:00:00Z',
        updated_at: '2024-01-15T10:00:00Z',
        region: {
          id: 1,
          name: 'Dakar',
          code: 'DKR',
          country: {
            id: 1,
            name: 'Sénégal',
            code: 'SN'
          }
        },
        _count: {
          users: 1234
        }
      }
    }
  })
  @ApiResponse({ status: 404, description: 'Ville non trouvée' })
  async findOne(@Param('id', ParseIntPipe) id: number) {
    return this.citiesService.findOne(id);
  }
}
