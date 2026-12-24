package com.bankingledger.ledger;

import java.time.LocalDateTime;
import jakarta.persistence.*;

@Entity
@Table(name = "stress_test_run")
public class StressTestRun {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long runID;

    private LocalDateTime dateTime;
    private int requestNo;
    private int successCount;
    private int failedCount;
    private long duration;              //milliseconds
    private double throughput;          //requests per second
    private boolean lockEnabled;        //true = safe (locked) run, false = unsafe run
    private int lostUpdates;            //deposits lost to the race condition
    @Column(columnDefinition = "TEXT")
    private String failureSummary;

    @Column(columnDefinition = "LONGTEXT")
    private String reportPayload;

    protected StressTestRun() {}        //JPA requires this

    public StressTestRun(int requestNo, int successCount, int failedCount, long duration, boolean lockEnabled, int lostUpdates) {
        this(requestNo, successCount, failedCount, duration, lockEnabled, lostUpdates, "");
    }

    public StressTestRun(int requestNo, int successCount, int failedCount, long duration,
                         boolean lockEnabled, int lostUpdates, String failureSummary) {

        if(successCount + failedCount != requestNo) {
            throw new IllegalArgumentException("Counts don't add up: " + successCount + " + " + failedCount + " != " + requestNo);
        }

        this.requestNo = requestNo;
        this.successCount = successCount;
        this.failedCount = failedCount;
        this.duration = duration;
        this.dateTime = LocalDateTime.now();
        this.lockEnabled = lockEnabled;
        this.lostUpdates = lostUpdates;
        this.failureSummary = failureSummary == null ? "" : failureSummary;

        if(duration == 0) {
            this.throughput = 0;
        }
        else {
            this.throughput = requestNo / (duration / 1000.0);
        }
    }

    public Long getRunID() {
        return runID;
    }

    public LocalDateTime getDateTime() {
        return dateTime;
    }

    public int getRequestNo() {
        return requestNo;
    }

    public int getSuccessCount() {
        return successCount;
    }

    public int getFailedCount() {
        return failedCount;
    }

    public long getDuration() {
        return duration;
    }

    public double getThroughput() {
        return throughput;
    }

    public boolean getLockEnabled() {
        return lockEnabled;
    }

    public int getLostUpdates() {
        return lostUpdates;
    }

    public String getFailureSummary() {
        return failureSummary;
    }

    public String getReportPayload() {
        return reportPayload;
    }

    public void setReportPayload(String reportPayload) {
        this.reportPayload = reportPayload;
    }

    @Override
    public String toString() {
        return "Stress Test Results \n Run ID: " + runID + " \n Date & Time: " + dateTime + " \n Request No: " + requestNo + " \n Success Count: " + successCount + " \n Failed Count: " + failedCount + " \n Duration: " + duration + "ms" + " \n Throughput: " + throughput + " req/sec";
    }

}