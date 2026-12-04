import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import {
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiParam,
  ApiTags,
} from '@nestjs/swagger';
import { JobsService } from './jobs.service.js';

@Controller('upload-jobs')
@ApiTags('Upload Jobs')
export class JobsController {
  constructor(private readonly jobs: JobsService) {}

  @Get(':jobId')
  @ApiOperation({ summary: 'Get an upload job status and processing result' })
  @ApiParam({ name: 'jobId', format: 'uuid' })
  @ApiOkResponse({ description: 'Current upload job status.' })
  @ApiNotFoundResponse({ description: 'Upload job not found.' })
  getStatus(@Param('jobId', new ParseUUIDPipe()) jobId: string) {
    return this.jobs.getStatus(jobId);
  }
}
