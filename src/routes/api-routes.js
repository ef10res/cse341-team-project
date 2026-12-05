// src/routes/api-routes.js
import { Router } from 'express';
import { getAllTrips, getTripById } from '../controllers/trips.js';
import { getSchedulesForTrip, getSchedulesForTripAndMonth } from '../controllers/schedules.js';
import { getAllBookings, getMyBookings } from '../controllers/bookings.js';
import { requireApiLogin } from '../middleware/auth.js';

const router = Router();

/**
 * @swagger
 * /api/trips:
 *   get:
 *     summary: Get a page of trips, optionally filtered by region, season or keyword
 *     description: >
 *       Returns one page of trips, sorted by name and then id. The region and
 *       season filters are exact and case-sensitive, and the q keyword matches
 *       any part of a trip's name or description (case-insensitive). Filters
 *       combine with AND, and pagination applies to the filtered results. Omit
 *       a filter to leave it off. Invalid values return 400 with an errors array
 *       listing every problem. A page past the last page, or a search with no
 *       matches, returns 200 with an empty list.
 *     tags: [Trips]
 *     parameters:
 *       - in: query
 *         name: page
 *         required: false
 *         schema:
 *           type: integer
 *           minimum: 1
 *           default: 1
 *         example: 1
 *         description: Page number to return (whole number, 1 or more)
 *       - in: query
 *         name: limit
 *         required: false
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 50
 *           default: 10
 *         example: 10
 *         description: Number of trips per page (whole number from 1 to 50)
 *       - in: query
 *         name: region
 *         required: false
 *         schema:
 *           type: string
 *           enum: [central, northern, kansai, hokkaido]
 *         example: kansai
 *         description: Only trips in this region (exact, lowercase). Omit to include all regions.
 *       - in: query
 *         name: season
 *         required: false
 *         schema:
 *           type: string
 *           enum: [spring, summer, autumn, winter]
 *         example: autumn
 *         description: Only trips whose best season is this one (exact, lowercase). Omit to include all seasons.
 *       - in: query
 *         name: q
 *         required: false
 *         schema:
 *           type: string
 *           minLength: 1
 *           maxLength: 100
 *         example: gorge
 *         description: >
 *           Keyword searched in the trip name and description (case-insensitive,
 *           matches any part of the text, trimmed before use, 1 to 100 characters).
 *           Special characters are treated as plain text.
 *     responses:
 *       200:
 *         description: One page of trips, the filters that were applied, and pagination metadata
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 trips:
 *                   type: array
 *                   items:
 *                     type: object
 *                 filters:
 *                   type: object
 *                   description: The filters applied to this request; null when a filter was not used
 *                   properties:
 *                     region:
 *                       type: string
 *                       nullable: true
 *                       example: kansai
 *                     season:
 *                       type: string
 *                       nullable: true
 *                       example: autumn
 *                     q:
 *                       type: string
 *                       nullable: true
 *                       example: gorge
 *                 pagination:
 *                   type: object
 *                   properties:
 *                     page:
 *                       type: integer
 *                       example: 1
 *                     limit:
 *                       type: integer
 *                       example: 10
 *                     totalItems:
 *                       type: integer
 *                       example: 21
 *                     totalPages:
 *                       type: integer
 *                       example: 3
 *                     hasNextPage:
 *                       type: boolean
 *                       example: true
 *                     hasPreviousPage:
 *                       type: boolean
 *                       example: false
 *       400:
 *         description: >
 *           One or more query parameters are invalid (page, limit, region,
 *           season or q). Every problem is listed in the errors array.
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 errors:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       field:
 *                         type: string
 *                         example: season
 *                       message:
 *                         type: string
 *                         example: "season must be one of: spring, summer, autumn, winter"
 *       500:
 *         description: Server error
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: Failed to fetch trips
 */
router.get('/trips', getAllTrips);
/**
 * @swagger
 * /api/trips/{id}:
 *   get:
 *     summary: Get one trip by its id
 *     tags: [Trips]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         example: alpine-panorama
 *         description: The slug id of the trip
 *     responses:
 *       200:
 *         description: The requested trip
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *       404:
 *         description: No trip has that id
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: Trip not found
 *       500:
 *         description: Server error
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: Failed to fetch trip
 */
router.get('/trips/:id', getTripById);

/**
 * @swagger
 * /api/trips/{id}/schedules:
 *   get:
 *     summary: Get the schedules of a trip, optionally for one month
 *     description: >
 *       Returns every schedule of the trip (active and inactive; check status).
 *       With the month query parameter, returns the schedules only if the trip
 *       operates in that month, otherwise an empty list.
 *     tags: [Schedules]
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *         example: alpine-panorama
 *         description: The slug id of the trip
 *       - in: query
 *         name: month
 *         required: false
 *         schema:
 *           type: integer
 *           minimum: 1
 *           maximum: 12
 *         example: 5
 *         description: Month number (1-12)
 *     responses:
 *       200:
 *         description: The schedules, wrapped in a schedules array (can be empty)
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 schedules:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       id:
 *                         type: integer
 *                         example: 1
 *                       tripId:
 *                         type: string
 *                         example: alpine-panorama
 *                       departureTime:
 *                         type: string
 *                         example: "08:30"
 *                       arrivalTime:
 *                         type: string
 *                         example: "13:00"
 *                       daysOfWeek:
 *                         type: array
 *                         items:
 *                           type: string
 *                         example: [monday, friday]
 *                       status:
 *                         type: boolean
 *                         example: true
 *       400:
 *         description: The month is not a whole number from 1 to 12
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: Month must be a whole number from 1 to 12
 *       404:
 *         description: No trip has that id
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: Trip not found
 *       500:
 *         description: Server error
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: Failed to fetch schedules
 */
router.get('/trips/:id/schedules', (req, res) => {
    if (req.query.month === undefined) {
        return getSchedulesForTrip(req, res);
    }

    return getSchedulesForTripAndMonth(req, res);
});

/**
 * @swagger
 * /api/bookings:
 *   get:
 *     summary: Get all bookings
 *     tags: [Bookings]
 *     responses:
 *       200:
 *         description: All bookings, wrapped in a bookings array
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 bookings:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       id:
 *                         type: string
 *                         example: JR4K2X9Q1A
 *                       scheduleId:
 *                         type: number
 *                         example: 1
 *                       tripId:
 *                         type: string
 *                         example: alpine-panorama
 *                       ticketClass:
 *                         type: string
 *                       selectedDay:
 *                         type: string
 *                         example: monday
 *                       passengers:
 *                         type: array
 *                         items:
 *                           type: object
 *                           properties:
 *                             firstName:
 *                               type: string
 *                             lastName:
 *                               type: string
 *                             email:
 *                               type: string
 *                             phone:
 *                               type: string
 *                       createdAt:
 *                         type: string
 *                         format: date-time
 *       500:
 *         description: Server error
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 message:
 *                   type: string
 *                   example: Failed to fetch bookings
 */
router.get('/bookings', getAllBookings);

/**
 * @swagger
 * /api/bookings/me:
 *   get:
 *     summary: Get the authenticated user's bookings
 *     tags: [Bookings]
 *     responses:
 *       200:
 *         description: Bookings retrieved successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 bookings:
 *                   type: array
 *                   items:
 *                     type: object
 *                     properties:
 *                       id:
 *                         type: string
 *                       scheduleId:
 *                         type: number
 *                       tripId:
 *                         type: string
 *                       ticketClass:
 *                         type: string
 *                       selectedDay:
 *                         type: string
 *       401:
 *         description: User is not authenticated
 *       500:
 *         description: Internal server error
 */
router.get('/bookings/me', requireApiLogin, getMyBookings);

export default router;