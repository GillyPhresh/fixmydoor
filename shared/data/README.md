# Canadian postal-area matching data

`canada-fsa-centroids.json` contains representative points for the 1,643 Forward Sortation Areas (FSAs) in Statistics Canada's 2021 Census boundary file. The points were simplified by 1,000 metres and projected in EPSG:3347. They support approximate straight-line technician ranking only; they are not exact customer or technician coordinates, road distances, travel times, or proof that a region is serviceable.

The source is the [Statistics Canada 2021 FSA boundary layer](https://geo.statcan.gc.ca/geo_wa/rest/services/2021/Digital_boundary_files/MapServer/14), used under the [Statistics Canada Open Licence](https://www.statcan.gc.ca/en/terms-conditions/open-licence). Statistics Canada and Canada Post do not endorse FixMyDoor Services. Postal codes are a Canada Post trademark.

Requests may be submitted from every province and territory. On-site service is offered only when staff have activated the regional coverage and an approved, available technician has a current category grant and a service radius that includes the request's FSA. A request without a supported postal prefix stays an unconfirmed enquiry; the system must not promise an appointment.

Refresh the file by running `node scripts/generate-canada-fsa-centroids.mjs` and review the source/licence metadata before committing an update.
