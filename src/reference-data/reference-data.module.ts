// src/reference-data/reference-data.module.ts

import { Module } from '@nestjs/common';


// Controllers
import { CountriesController } from './controllers/countries.controller';
import { RegionsController } from './controllers/regions.controller';
import { CategoriesController } from './controllers/categories.controller';
import { ProfessionsController } from './controllers/professions.controller';
import { EducationLevelsController } from './controllers/education-levels.controller';

// Services
import { CountriesService } from './services/countries.service';
import { RegionsService } from './services/regions.service';
import { CategoriesService } from './services/categories.service';
import { ProfessionsService } from './services/professions.service';
import { EducationLevelsService } from './services/education-levels.service';
import { PrismaModule } from '../../prisma/prisma.module';
import { CitiesController } from './controllers/cities.controller';
import { CitiesService } from './services/cities.service';

@Module({
  imports: [PrismaModule],
  controllers: [
    CountriesController,
    RegionsController,
    CategoriesController,
    ProfessionsController,
    EducationLevelsController,
    CitiesController
  ],
  providers: [
    CountriesService,
    RegionsService,
    CategoriesService,
    ProfessionsService,
    EducationLevelsService,
    CitiesService
  ],
  exports: [
    CountriesService,
    RegionsService,
    CategoriesService,
    ProfessionsService,
    EducationLevelsService,
    CitiesService,
  ]
})
export class ReferenceDataModule {}
